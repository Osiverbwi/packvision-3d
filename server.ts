import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';

const PORT = Number(process.env.PORT || 3000);
const SUPABASE_URL = process.env.SUPABASE_URL?.replace(/\/$/, '') || '';
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const isSupabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY);

async function supabaseFetch(endpoint: string, init?: RequestInit) {
  return fetch(`${SUPABASE_URL}/rest/v1/${endpoint}`, {
    ...init,
    headers: {
      apikey: SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      persistenceMode: isSupabaseConfigured ? 'supabase' : 'local-demo',
    });
  });

  app.get('/api/projects', async (_req: Request, res: Response) => {
    if (!isSupabaseConfigured) {
      res.json({ mode: 'local-demo', projects: [] });
      return;
    }
    try {
      const upstream = await supabaseFetch(
        'packvision_projects?select=id,name,data,updated_at&order=updated_at.desc'
      );
      if (!upstream.ok) {
        res.status(502).json({ error: 'Failed to query Supabase projects' });
        return;
      }
      const rows = (await upstream.json()) as Array<{ data: unknown }>;
      res.json({
        mode: 'supabase',
        projects: rows.map((r) => r.data).filter(Boolean),
      });
    } catch {
      res.status(500).json({ error: 'Supabase request error' });
    }
  });

  app.post('/api/projects', async (req: Request, res: Response) => {
    const project = req.body as { id?: string; name?: string; updatedAt?: string };
    if (!project || typeof project.id !== 'string' || typeof project.name !== 'string') {
      res.status(400).json({ error: 'Invalid project payload' });
      return;
    }
    if (!isSupabaseConfigured) {
      res.json({ mode: 'local-demo', project });
      return;
    }
    try {
      const upstream = await supabaseFetch('packvision_projects', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
        body: JSON.stringify({
          id: project.id,
          name: project.name,
          data: project,
          updated_at: project.updatedAt || new Date().toISOString(),
        }),
      });
      if (!upstream.ok) {
        res.status(502).json({ error: 'Failed to persist project to Supabase' });
        return;
      }
      res.status(201).json({ mode: 'supabase', project });
    } catch {
      res.status(500).json({ error: 'Supabase insert error' });
    }
  });

  app.put('/api/projects/:id', async (req: Request, res: Response) => {
    const { id } = req.params;
    const project = req.body as { id?: string; name?: string; updatedAt?: string };
    if (!id || !project || typeof project.name !== 'string') {
      res.status(400).json({ error: 'Invalid project update payload' });
      return;
    }
    if (!isSupabaseConfigured) {
      res.json({ mode: 'local-demo', project });
      return;
    }
    try {
      const upstream = await supabaseFetch(
        `packvision_projects?id=eq.${encodeURIComponent(id)}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            name: project.name,
            data: { ...project, id },
            updated_at: project.updatedAt || new Date().toISOString(),
          }),
        }
      );
      if (!upstream.ok) {
        res.status(502).json({ error: 'Failed to update project in Supabase' });
        return;
      }
      res.json({ mode: 'supabase', project });
    } catch {
      res.status(500).json({ error: 'Supabase update error' });
    }
  });

  app.delete('/api/projects/:id', async (req: Request, res: Response) => {
    const { id } = req.params;
    if (!id) {
      res.status(400).json({ error: 'Missing project id' });
      return;
    }
    if (!isSupabaseConfigured) {
      res.json({ mode: 'local-demo', deleted: id });
      return;
    }
    try {
      const upstream = await supabaseFetch(
        `packvision_projects?id=eq.${encodeURIComponent(id)}`,
        { method: 'DELETE' }
      );
      if (!upstream.ok) {
        res.status(502).json({ error: 'Failed to delete project from Supabase' });
        return;
      }
      res.json({ mode: 'supabase', deleted: id });
    } catch {
      res.status(500).json({ error: 'Supabase delete error' });
    }
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);

    // Fallback index.html for SPA routes in dev
    app.use('*', async (req, res, next) => {
      if (req.originalUrl.startsWith('/api/')) {
        next();
        return;
      }
      try {
        const rawHtml = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf-8');
        const html = await vite.transformIndexHtml(req.originalUrl, rawHtml);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(html);
      } catch (err) {
        next(err);
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PackVision 3D server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();

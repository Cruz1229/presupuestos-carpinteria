'use client';

import { useEffect, useState } from 'react';

type Status = 'pendiente' | 'conectado' | 'sin conexión';

async function probe(path: string): Promise<Status> {
  try {
    const response = await fetch(path, { cache: 'no-store', signal: AbortSignal.timeout(5000) });
    if (!response.ok) return 'sin conexión';
    const data: unknown = await response.json();
    return typeof data === 'object' && data !== null && 'status' in data && data.status === 'ok'
      ? 'conectado' : 'sin conexión';
  } catch {
    return 'sin conexión';
  }
}

export default function Home() {
  const [api, setApi] = useState<Status>('pendiente');
  const [db, setDb] = useState<Status>('pendiente');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    void Promise.all([probe('/api/health'), probe('/api/health/db')]).then(([a, d]) => {
      if (active) { setApi(a); setDb(d); }
    });
    return () => { active = false; };
  }, [attempt]);

  const rows = [
    { name: 'Frontend · Next.js', value: 'conectado' },
    { name: 'Backend · NestJS', value: api },
    { name: 'Base de datos · PostgreSQL', value: db },
  ];

  return (
    <main className="mx-auto max-w-3xl px-6 py-16">
      <p className="text-sm font-semibold tracking-widest uppercase text-teal-800">Entorno local</p>
      <h1 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">Presupuestos Carpintería</h1>
      <p className="mt-3 text-stone-600">Comprobación de la conexión entre los tres componentes del sistema.</p>
      <section aria-label="Estado de servicios" aria-live="polite" className="mt-8 rounded-xl border border-stone-200 bg-white p-6 shadow-sm">
        {rows.map(({ name, value }) => (
          <div key={name} className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 py-4 last:border-0">
            <span className="font-medium">{name}</span>
            <span className={value === 'conectado' ? 'font-medium text-teal-800' : value === 'pendiente' ? 'text-stone-600' : 'font-medium text-red-700'}>{value}</span>
          </div>
        ))}
        <button type="button" onClick={() => { setApi('pendiente'); setDb('pendiente'); setAttempt(n => n + 1); }} className="mt-4 rounded-lg bg-teal-800 px-4 py-2 text-white hover:bg-teal-900">Volver a comprobar</button>
      </section>
      <p className="mt-5 text-sm text-stone-600">Base inicial de desarrollo. Aún no contiene módulos comerciales ni datos de clientes.</p>
    </main>
  );
}

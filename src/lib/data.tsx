import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Dataset, Person } from './types';

const Context = createContext<Dataset | null>(null);
let request: Promise<Dataset> | null = null;
const load = () => (request ??= fetch('/data/predictions.json').then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json() as Promise<Dataset>; }).catch((e) => { request = null; throw e; }));

/** Loads the predictions once and hands them to every page. */
export function DataGate({ children }: { children: ReactNode }) {
  const [data, setData] = useState<Dataset | null>(null);
  const [failed, setFailed] = useState(0);
  useEffect(() => {
    let live = true;
    load().then((d) => live && setData(d), () => live && setFailed((n) => n || 1));
    return () => { live = false; };
  }, [failed]);
  if (data) return <Context.Provider value={data}>{children}</Context.Provider>;
  return (
    <div className="wrap" style={{ minHeight: '80vh', paddingTop: 80 }} aria-busy={!failed}>
      {failed > 0 && <button type="button" className="poster" style={{ fontSize: 56 }} onClick={() => setFailed((n) => n + 1)}>Could not load. Try again</button>}
    </div>
  );
}

export function useData(): Dataset {
  const data = useContext(Context);
  if (!data) throw new Error('useData needs DataGate');
  return data;
}
export const usePerson = (id: string): Person | undefined => useData().people.find((p) => p.id === id);
/** "Hanson" for "Victor Davis Hanson". */
export const surname = (p: Person) => p.name.split(' ').pop()!;
export const forename = (p: Person) => p.name.split(' ').slice(0, -1).join(' ');

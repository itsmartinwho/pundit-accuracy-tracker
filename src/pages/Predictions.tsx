import { useEffect } from 'react';
import { CallList } from '@/components/CallList';
import { useData } from '@/lib/data';
import './Predictions.css';

export default function Predictions() {
  const data = useData();
  useEffect(() => {
    const before = document.title;
    document.title = 'Every prediction | Pundit Accuracy Tracker';
    return () => { document.title = before; };
  }, []);
  return (
    <div className="wrap pr-page">
      <CallList rows={data.predictions} mixed years heading={(count) => (
        <h1 className="poster">Every prediction <span className="num" aria-live="polite">{count}</span></h1>
      )} />
    </div>
  );
}

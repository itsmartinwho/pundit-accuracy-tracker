import { useEffect } from 'react';
import { Link } from 'react-router-dom';

export default function NotFound() {
  useEffect(() => {
    const before = document.title;
    document.title = 'Nothing here | Pundit Accuracy Tracker';
    return () => { document.title = before; };
  }, []);
  return (
    <div className="wrap" style={{ paddingTop: 'clamp(48px, 9vw, 130px)', minHeight: '56vh' }}>
      <h1 className="poster" style={{ fontSize: 'clamp(68px, 15vw, 240px)' }}>Nothing here</h1>
      <Link to="/" style={{ display: 'inline-block', marginTop: 28, padding: '12px 0', fontSize: 20, fontWeight: 660, textDecoration: 'underline', textUnderlineOffset: 5 }}>Home</Link>
    </div>
  );
}

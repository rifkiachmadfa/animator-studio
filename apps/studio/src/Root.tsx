/** Two screens, chosen by the URL hash: the package preview and local production. */
import { useSyncExternalStore } from 'react';
import { App } from './App.js';
import { ProductionPage } from './production/ProductionPage.js';

const subscribe = (notify: () => void) => {
  addEventListener('hashchange', notify);
  return () => removeEventListener('hashchange', notify);
};

export function Root() {
  const hash = useSyncExternalStore(subscribe, () => location.hash);
  if (hash === '#production') return <ProductionPage />;
  return (
    <>
      <nav className="p-2 text-right"><a href="#production" className="underline">Production</a></nav>
      <App />
    </>
  );
}

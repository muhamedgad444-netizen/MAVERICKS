import React, { useEffect, useState } from 'react';
import { fetchConfiguration, fetchModels } from './utils/api.js';
import HomePage from './components/HomePage.jsx';
import Configurator from './components/Configurator.jsx';

export default function App() {
  const [models, setModels] = useState(null);
  const [view, setView] = useState('home'); // 'home' | 'studio'
  const [initialConfig, setInitialConfig] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const params = new URLSearchParams(window.location.search);
        const buildCode = params.get('build');
        const [{ models: fetchedModels }, savedConfig] = await Promise.all([
          fetchModels(),
          buildCode ? fetchConfiguration(buildCode).catch(() => null) : Promise.resolve(null),
        ]);
        if (!active) return;
        setModels(fetchedModels);
        if (savedConfig) {
          setInitialConfig(savedConfig);
          setView('studio');
        } else {
          document.title = 'MAVERICKS — Bespoke Studio';
        }
      } catch (err) {
        if (!active) return;
        setError(err.message || 'Unable to connect to the backend API.');
      }
    }
    load();
    return () => {
      active = false;
    };
  }, []);

  if (error) {
    return (
      <div className="boot-error">
        <div style={{ fontSize: '18px', fontWeight: 400 }}>Backend Unavailable</div>
        <div style={{ fontSize: '13px', color: '#a89c9c', maxWidth: '420px' }}>{error}</div>
      </div>
    );
  }

  if (!models) return null;

  if (view === 'home') {
    return (
      <HomePage
        models={models}
        onEnterConfigurator={(modelIdx, paintIdx = 0) => {
          const mod = models[modelIdx] || models[0];
          setInitialConfig({
            modelId: mod.id,
            paintIndex: paintIdx,
            wheelIndex: 0,
            interiorIndex: 0,
          });
          setView('studio');
        }}
        onLoadBuild={(cfg) => {
          setInitialConfig(cfg);
          setView('studio');
        }}
      />
    );
  }

  return (
    <Configurator
      models={models}
      initialConfig={initialConfig}
      onBackHome={() => {
        const url = new URL(window.location.href);
        url.searchParams.delete('build');
        window.history.replaceState({}, '', url.toString());
        document.title = 'MAVERICKS — Bespoke Studio';
        setView('home');
      }}
    />
  );
}

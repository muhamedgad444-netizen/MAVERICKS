export async function fetchModels() {
  const res = await fetch('/api/models');
  if (!res.ok) throw new Error(`Failed to load models (${res.status})`);
  const data = await res.json();
  return {
    models: data.models,
    dbMode: res.headers.get('X-DB-Mode') || 'postgresql',
  };
}

export async function saveConfiguration({ modelId, paintIndex, wheelIndex, interiorIndex }) {
  const res = await fetch('/api/configurations', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ modelId, paintIndex, wheelIndex, interiorIndex }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to save configuration');
  return data.configuration;
}

export async function fetchConfiguration(code) {
  const res = await fetch(`/api/configurations/${encodeURIComponent(code)}`);
  if (!res.ok) return null;
  const data = await res.json();
  return data.configuration;
}

export async function submitOrder(payload) {
  const res = await fetch('/api/orders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to place reservation');
  return data.order;
}

export async function fetchOrders() {
  const res = await fetch('/api/orders');
  if (!res.ok) return [];
  const data = await res.json();
  return data.orders || [];
}

/// <reference types="vite/client" />
const production = location.origin === 'https://galleypro.vercel.app';
export const crewEnabled = production || import.meta.env.MODE === 'crew';
export const crewOrigin = production ? 'https://galley-crew.galleypro-crew.workers.dev' : location.origin;

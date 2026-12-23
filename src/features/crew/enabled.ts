/// <reference types="vite/client" />
// A plain static build (including Vercel) has no room server.
export const crewEnabled = import.meta.env.MODE === 'crew';

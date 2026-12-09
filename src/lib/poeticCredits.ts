// Audius metadata audit, 2026-12-09. Exact recording IDs only.
const inspired = new Set(['42rjrBr','E7G7byo','pGoWwvm','9kd9PKw','zZZOpOZ','bp4v3zP','KbzdG49','xzjKlxX']);
const attributed = new Set(['NkpqmQ8','OGB9GQz','kKgb1pB','Ja2RrJk','2Mj0qad']);
export function poeticCredit(id: string): string | undefined {
  if (inspired.has(id)) return 'Inspiración poética: Pilar Fernández Reina';
  if (id === 'q7Y795Y') return 'Poesía / podcast: Pilar Fernández Reina';
  if (attributed.has(id)) return 'Poesía atribuida a Pilar Fernández Reina';
  return undefined;
}

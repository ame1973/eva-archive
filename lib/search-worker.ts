import { createRanker } from './search-rank';

const index = createRanker();
self.onmessage = ({ data }) => {
  if (data.entries) index.add(data.entries);
  else self.postMessage({ id: data.id, ids: index.rank(data.query, data.sort) });
};

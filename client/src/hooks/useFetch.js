import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../services/api.js';

export default function useFetch(url, { initial = null } = {}) {
  const [state, setState] = useState({ data: initial, loading: !!url, error: '' });
  const seq = useRef(0);
  const reload = useCallback(async () => {
    if (!url) return;
    const n = ++seq.current;
    try {
      const data = await api.get(url);
      if (n === seq.current) setState({ data, loading: false, error: '' });
    } catch (e) {
      if (n === seq.current) setState((s) => ({ ...s, loading: false, error: e.message }));
    }
  }, [url]);
  useEffect(() => { setState((s) => ({ ...s, loading: !!url, error: '' })); reload(); }, [url, reload]);
  return { ...state, reload };
}

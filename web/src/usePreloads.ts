import { useEffect, useState } from "react";
import { apiErrorMessage } from "@precursor/host";
import { preloadsApi } from "./api";
import { measureKey, type Catalogue, type Draft, type Measure, type Preload, type Suggestion } from "./preloads";

/** The catalogue (once), a measure of the chosen reads (again when they change), suggestions. */
export function usePreloadData(preloads: Preload[]) {
  const [catalogue, setCatalogue] = useState<Catalogue | null>(null);
  const [measure, setMeasure] = useState<Measure | null>(null);
  const [measuring, setMeasuring] = useState(false);
  const [measureError, setMeasureError] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const key = measureKey(preloads);

  useEffect(() => {
    void preloadsApi.catalogue().then(setCatalogue, () => {});
    void preloadsApi.suggestions().then(setSuggestions, () => {});
  }, []);

  useEffect(() => {
    let alive = true;
    const timer = window.setTimeout(() => {
      setMeasuring(true);
      preloadsApi.measure(preloads).then(
        (m) => alive && (setMeasure(m), setMeasureError(null)),
        (e: unknown) => alive && setMeasureError(apiErrorMessage(e)),
      ).finally(() => alive && setMeasuring(false));
    }, 700);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
    // `key` is what the measure depends on; a new array each render must not re-read.
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  return { catalogue, measure, measuring, measureError, suggestions };
}

/** A request in words, turned into a tried read. */
export function useDraft() {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const prepare = async (text: string) => {
    if (!text.trim()) {
      setError("Dites ce qu'il faut lire.");
      return;
    }
    setBusy(true);
    setError(null);
    setDraft(null);
    try {
      setDraft(await preloadsApi.draft(text.trim()));
    } catch (e) {
      setError(apiErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return { draft, busy, error, prepare, clear: () => (setDraft(null), setError(null)), clearError: () => setError(null) };
}

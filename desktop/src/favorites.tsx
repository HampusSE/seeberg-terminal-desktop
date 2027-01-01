import { useMemo, useState } from "react";
import { Star } from "lucide-react";
import { readLibrary, organize, libraryStorage, changeStar, type Library } from "./library";
import type { Board, Security } from "./stockholm";
import type { Hit } from "./bank";

export function useFavorites(notify: (s: string) => void, board?: Board) {
  const [saved, set] = useState<Library | null>(() => {
    try {
      return readLibrary(localStorage);
    } catch {
      return null;
    }
  });
  const { ids, hits } = useMemo(
    () => organize(saved ?? { ids: [], instruments: [] }, board?.rows ?? []),
    [saved, board],
  );
  function toggle(selection: string | Hit) {
    if (!saved) return notify("Den lokala listan kunde inte läsas. Inget har skrivits över.");
    try {
      const next = changeStar(saved, selection);
      localStorage.setItem(libraryStorage, JSON.stringify(next));
      set(next);
    } catch (e) {
      notify(
        e instanceof Error && e.message === "Listan är full"
          ? "Listan har plats för 100 andra instrument."
          : "Det gick inte att spara favoriter på datorn.",
      );
    }
  }
  return { ids, hits, unavailable: saved === null, toggle };
}
export type Favorites = ReturnType<typeof useFavorites>;
export function Follow({ row, list }: { row: Security; list: Favorites }) {
  const active = list.ids.includes(row.book);
  const label = (active ? "Ta bort från Min lista" : "Lägg till i Min lista") + " · " + row.name;
  return (
    <button
      className="pin-stock"
      aria-label={label}
      aria-pressed={active}
      title={label}
      onClick={(e) => {
        e.stopPropagation();
        list.toggle(row.book);
      }}
    >
      <Star fill={active ? "currentColor" : "none"} />
    </button>
  );
}

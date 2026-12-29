import { useEffect } from 'react';

// Only warm the art for the selected Original, never both decks in the lobby.
export function useArtwork(sources: readonly string[]) {
  useEffect(() => {
    const images = sources.map(src => {
      const image = new Image();
      image.src = src;
      void image.decode().catch(() => {}); // A failed decode can still load normally in <img>.
      return image;
    });
    return () => { images.length = 0; };
  }, [sources]);
}

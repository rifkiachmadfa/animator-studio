import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';

interface Props {
  host: RefObject<HTMLDivElement | null>;
  /** Stage size in stage pixels. */
  width: number;
  height: number;
  /** Editor controls drawn over the picture; `scale` is screen pixels per stage pixel. */
  overlay?: (scale: number) => ReactNode;
}

/** Fits the full-size stage into the available space, keeping its aspect ratio. */
export function Stage({ host, width, height, overlay }: Props) {
  const area = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);

  useLayoutEffect(() => {
    const node = area.current!;
    const fit = () => setScale(Math.min(node.clientWidth / width, node.clientHeight / height));
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(node);
    return () => observer.disconnect();
  }, [width, height]);

  return (
    <div ref={area} className="flex min-h-0 flex-1 items-center justify-center overflow-hidden">
      <div data-testid="stage" role={overlay ? 'group' : 'img'} aria-label="Scene preview" className="relative overflow-hidden bg-black"
        style={{ width: width * scale, height: height * scale }}>
        <div ref={host} className="absolute left-0 top-0 origin-top-left" style={{ width, height, transform: `scale(${scale})` }} />
        {scale > 0 && overlay?.(scale)}
      </div>
    </div>
  );
}

"use client";

import React, { useEffect, useRef } from "react";
import * as echarts from "echarts";

export interface AtlasEChartProps {
  option: echarts.EChartsOption;
  height?: number;
  ariaLabel?: string;
}

export function AtlasEChart({ option, height = 280, ariaLabel = "Financial analytical visualization" }: AtlasEChartProps) {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const instance = echarts.init(el, undefined, { renderer: "svg" });
    instance.setOption({
      backgroundColor: "transparent",
      textStyle: { color: "#8A8782", fontFamily: "'Instrument Sans', 'Inter Tight', system-ui, sans-serif" },
      ...option,
    });
    const ro = new ResizeObserver(() => instance.resize());
    ro.observe(el);
    return () => {
      ro.disconnect();
      instance.dispose();
    };
  }, [option]);

  return <div ref={ref} style={{ width: "100%", height: `${height}px` }} aria-label={ariaLabel} />;
}

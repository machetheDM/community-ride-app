import React, { useState } from "react";
import { StyleSheet, View, useWindowDimensions } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { color } from "@/constants/theme";
import { RINGS, SCENE, SCENES, STREETS, TRACE, TRAIL, TRAIL_PIN, type SceneName } from "./scenes";

/** One straight street as a turned bar: no picture in memory, whatever its length. */
function Bar({ piece: [x1, y1, x2, y2], unit, wide, fill }: { piece: readonly [number, number, number, number]; unit: number; wide: number; fill: string }) {
  const long = Math.hypot(x2 - x1, y2 - y1) * unit + wide;
  return (
    <View
      style={{
        position: "absolute", width: long, height: wide, borderRadius: wide / 2, backgroundColor: fill,
        left: ((x1 + x2) / 2) * unit - long / 2, top: ((y1 + y2) / 2) * unit - wide / 2,
        transform: [{ rotate: `${Math.atan2(y2 - y1, x2 - x1)}rad` }],
      }}
    />
  );
}

const Disc = ({ unit, r, style }: { unit: number; r: number; style: object }) => (
  <View style={[{ position: "absolute", left: (TRAIL_PIN.x - r) * unit, top: (TRAIL_PIN.y - r) * unit, width: 2 * r * unit, height: 2 * r * unit, borderRadius: r * unit }, style]} />
);

/**
 * What a page stands on instead of plain grey (the owner's request, 29 December 2026): faded
 * streets with the live route climbing to a pin, and a township along the foot. The scene says
 * which page it is: `homes`, `shops`, the `road` or an event (`gather`). The first child of a page;
 * cards and words go over it and it stays still while they scroll. Decoration: a screen reader
 * skips it and touches pass through.
 */
export const PageGround = React.memo(function PageGround({ scene = "homes" }: { scene?: SceneName }) {
  const { width } = useWindowDimensions();
  // The tallest the page has been: the town must not climb up on the keyboard.
  const [height, setHeight] = useState(0);
  const unit = width / TRACE.width;
  const town = (width * SCENE.height) / SCENE.width;
  const { far, mid, near, route, stops } = SCENES[scene];
  // Two of the four look the other way, so moving between tabs changes the streets as well.
  const turned = scene === "shops" || scene === "gather";
  return (
    <View
      style={styles.page}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      onLayout={(e) => { const h = e.nativeEvent.layout.height; setHeight((was) => Math.max(was, h)); }}
      testID="page-ground"
    >
      {height > 0 ? (
        <>
          <View style={[styles.streets, { top: height - town - (TRACE.height - 60) * unit }, turned && styles.turned]}>
            {RINGS.map((r) => <Disc key={r} unit={unit} r={r} style={styles.ring} />)}
            <Disc unit={unit} r={RINGS[0]} style={styles.halo} />
            {STREETS.map((piece, i) => <Bar key={i} piece={piece} unit={unit} wide={19} fill={color.traceFar} />)}
            {STREETS.map((piece, i) => <Bar key={i} piece={piece} unit={unit} wide={14} fill={color.street} />)}
            {TRAIL.map((piece, i) => <Bar key={i} piece={piece} unit={unit} wide={5} fill={color.traceRoute} />)}
            <Disc unit={unit} r={13} style={styles.pin} />
            <Disc unit={unit} r={5} style={styles.eye} />
          </View>
          <View style={[styles.town, { top: height - town, height: town }]}>
            <Svg width={width} height={town} viewBox={`0 0 ${SCENE.width} ${SCENE.height}`}>
              <Path d={far} fill={color.traceFar} />
              <Path d={mid} fill={color.traceNear} />
              <Path d={near} fill={color.traceNear} />
              <Path d={route} fill="none" stroke={color.surface} strokeWidth={16} />
              <Path d={route} fill="none" stroke={color.traceRoute} strokeWidth={4} />
              {stops.map(([x, y]) => <Circle key={x} cx={x} cy={y} r={6} fill={color.street} stroke={color.traceRoute} strokeWidth={4} />)}
            </Svg>
          </View>
        </>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  root: { flex: 1 },
  page: { ...StyleSheet.absoluteFill, backgroundColor: color.surface, overflow: "hidden" },
  streets: { position: "absolute", left: 0, right: 0, height: 0 },
  turned: { transform: [{ scaleX: -1 }] },
  town: { position: "absolute", left: 0, right: 0 },
  ring: { borderWidth: 2, borderColor: color.traceFar },
  halo: { backgroundColor: color.traceFar },
  pin: { backgroundColor: color.traceRoute },
  eye: { backgroundColor: color.street },
});

/** A page whose root is its own scrolling list: the ground behind, the list over it. */
export function OnGround({ scene, children }: { scene?: SceneName; children: React.ReactNode }) {
  return <View style={styles.root}><PageGround scene={scene} />{children}</View>;
}

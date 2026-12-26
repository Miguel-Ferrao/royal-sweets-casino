import gsap from 'gsap';
import type { Container } from 'pixi.js';

// A battle may close halfway through a fall. Some outgoing symbols are already
// absent from the grid arrays, but their delayed tweens still target the stage.
export function stopStageTweens(stage?: Container) {
  if (!stage) return;
  const targets: object[] = [];
  function visit(node: Container) {
    if (node.destroyed) return;
    targets.push(node, node.position, node.scale);
    node.children.forEach(visit);
  }
  visit(stage);
  // Kill the full tween, including delayed properties GSAP has yet to initialise.
  for (const tween of gsap.getTweensOf(targets)) tween.kill();
}

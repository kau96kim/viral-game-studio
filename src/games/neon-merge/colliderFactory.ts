import type { OrbTierSpec } from './rules';

export interface MatterAdapter {
  bodies: MatterJS.BodiesFactory;
  body: MatterJS.BodyFactory;
}

/**
 * Single source of truth for Matter.js non-circular squishy colliders.
 * Every part is strictly convex, mirror-symmetric (com.x === 0), and
 * explicitly mass-normalized so overlapping compound parts never skew mass.
 */
export function createOrbMatterBody(
  matter: MatterAdapter,
  spec: OrbTierSpec,
  worldX: number,
  worldY: number
): MatterJS.BodyType {
  const R = spec.radius;
  const partOpts: MatterJS.IBodyDefinition = {
    restitution: spec.restitution,
    friction: 0.06,
    frictionAir: 0.008,
    slop: 0.005
  };

  let body: MatterJS.BodyType;

  switch (spec.shape) {
    case 'squircle': {
      const side = R * 1.84;
      body = matter.bodies.rectangle(0, 0, side, side, {
        ...partOpts,
        chamfer: { radius: R * 0.54, quality: 10 }
      });
      break;
    }

    case 'cat_ears': {
      const head = matter.bodies.circle(0, R * 0.14, R * 0.82, partOpts, 40);
      const earL = matter.bodies.polygon(-R * 0.54, -R * 0.56, 3, R * 0.44, {
        ...partOpts,
        chamfer: { radius: R * 0.1, quality: 6 }
      });
      matter.body.rotate(earL, (48 * Math.PI) / 180);

      const earR = matter.bodies.polygon(R * 0.54, -R * 0.56, 3, R * 0.44, {
        ...partOpts,
        chamfer: { radius: R * 0.1, quality: 6 }
      });
      matter.body.rotate(earR, (12 * Math.PI) / 180);

      body = matter.body.create({ parts: [head, earL, earR], ...partOpts });
      break;
    }

    case 'star_cushion': {
      const star = matter.bodies.polygon(0, 0, 5, R * 1.15, {
        ...partOpts,
        chamfer: { radius: R * 0.34, quality: 8 }
      });
      matter.body.rotate(star, Math.PI / 2);
      body = star;
      break;
    }

    case 'paw_jelly': {
      const palm = matter.bodies.circle(0, R * 0.14, R * 0.79, partOpts, 36);
      const toeL = matter.bodies.circle(-R * 0.56, -R * 0.44, R * 0.3, partOpts, 24);
      const toeM = matter.bodies.circle(0, -R * 0.66, R * 0.31, partOpts, 24);
      const toeR = matter.bodies.circle(R * 0.56, -R * 0.44, R * 0.3, partOpts, 24);
      body = matter.body.create({ parts: [palm, toeL, toeM, toeR], ...partOpts });
      break;
    }

    case 'loaf_capsule': {
      const capR = R * 0.82;
      const halfSpan = R * 0.28;
      const boxH = 2 * capR * Math.cos(Math.PI / 32);
      const box = matter.bodies.rectangle(0, 0, halfSpan * 2, boxH, partOpts);
      const capL = matter.bodies.circle(-halfSpan, 0, capR, partOpts, 32);
      const capRBody = matter.bodies.circle(halfSpan, 0, capR, partOpts, 32);
      body = matter.body.create({ parts: [box, capL, capRBody], ...partOpts });
      break;
    }

    case 'berry_hex': {
      body = matter.bodies.polygon(0, 0, 6, R * 1.12, {
        ...partOpts,
        chamfer: { radius: R * 0.32, quality: 8 }
      });
      break;
    }

    case 'heart_cushion': {
      // C1-tangent plump candy heart: two upper lobes smoothly tangent to 45-deg rounded diamond
      const lobeL = matter.bodies.circle(-R * 0.36, -R * 0.22, R * 0.6, partOpts, 36);
      const lobeR = matter.bodies.circle(R * 0.36, -R * 0.22, R * 0.6, partOpts, 36);
      const diamond = matter.bodies.rectangle(0, R * 0.16, R * 1.1718, R * 1.1718, {
        ...partOpts,
        chamfer: { radius: R * 0.24, quality: 8 }
      });
      matter.body.rotate(diamond, Math.PI / 4);
      body = matter.body.create({ parts: [lobeL, lobeR, diamond], ...partOpts });
      break;
    }

    case 'circle':
    default: {
      body = matter.bodies.circle(0, 0, R, partOpts, 40);
      break;
    }
  }

  matter.body.setMass(body, spec.mass * 2.2);
  matter.body.setPosition(body, { x: worldX, y: worldY });
  return body;
}

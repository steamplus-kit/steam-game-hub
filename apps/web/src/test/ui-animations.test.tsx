import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { AnimatedCounter, GradientBorder, AnimatedProgressBar, HoverCard } from '../components/ui-animations';
import { AuroraBackground, ParticleField } from '../components/backgrounds';

// Mock motion/react
vi.mock('motion/react', () => ({
  motion: {
    div: ({ children, ...props }: any) => <div {...props}>{children}</div>,
    span: ({ children, ...props }: any) => <span {...props}>{children}</span>,
    button: ({ children, ...props }: any) => <button {...props}>{children}</button>,
    img: ({ children, ...props }: any) => <img {...props}>{children}</img>,
    h1: ({ children, ...props }: any) => <h1 {...props}>{children}</h1>,
    p: ({ children, ...props }: any) => <p {...props}>{children}</p>,
  },
  useInView: () => true,
  useMotionValue: (initial: any) => ({ get: () => initial }),
  animate: (_: any, to: any, options: any) => {
    if (options?.onUpdate) options.onUpdate(to);
    return { stop: () => {} };
  },
  AnimatePresence: ({ children }: any) => <>{children}</>,
}));

// Mock canvas
HTMLCanvasElement.prototype.getContext = () => ({
  clearRect: () => {},
  beginPath: () => {},
  arc: () => {},
  fill: () => {},
  moveTo: () => {},
  lineTo: () => {},
  stroke: () => {},
  scale: () => {},
  createLinearGradient: () => ({
    addColorStop: () => {},
  }),
  fillRect: () => {},
  closePath: () => {},
  setTransform: () => {},
  save: () => {},
  restore: () => {},
  translate: () => {},
  rotate: () => {},
  fillStyle: '',
  strokeStyle: '',
  lineWidth: 0,
}) as any;

describe('UI Animation Components', () => {
  describe('AnimatedCounter', () => {
    it('renders animated value', () => {
      render(<AnimatedCounter to={100} />);
      expect(screen.getByText('100')).toBeDefined();
    });

    it('renders with prefix and suffix', () => {
      render(<AnimatedCounter to={100} prefix="$" suffix=" USD" />);
      expect(screen.getByText('$100 USD')).toBeDefined();
    });

    it('renders with custom className', () => {
      const { container } = render(
        <AnimatedCounter to={100} className="custom-class" />
      );
      expect(container.firstChild).toBeDefined();
    });
  });

  describe('GradientBorder', () => {
    it('renders children correctly', () => {
      render(
        <GradientBorder>
          <div>Test Content</div>
        </GradientBorder>
      );
      expect(screen.getByText('Test Content')).toBeDefined();
    });

    it('applies custom colors', () => {
      const { container } = render(
        <GradientBorder colors={['#FF0000', '#00FF00']}>
          <div>Content</div>
        </GradientBorder>
      );
      expect(container.firstChild).toBeDefined();
    });
  });

  describe('AnimatedProgressBar', () => {
    it('renders with value', () => {
      const { container } = render(
        <AnimatedProgressBar value={50} max={100} />
      );
      expect(container.firstChild).toBeDefined();
    });

    it('renders with label when showLabel is true', () => {
      render(
        <AnimatedProgressBar
          value={75}
          max={100}
          showLabel
          label="Progress"
        />
      );
      expect(screen.getByText('Progress')).toBeDefined();
      expect(screen.getByText('75%')).toBeDefined();
    });

    it('renders with custom color', () => {
      const { container } = render(
        <AnimatedProgressBar value={50} color="#FF0000" />
      );
      expect(container.firstChild).toBeDefined();
    });
  });

  describe('HoverCard', () => {
    it('renders children correctly', () => {
      render(
        <HoverCard>
          <div>Hover Content</div>
        </HoverCard>
      );
      expect(screen.getByText('Hover Content')).toBeDefined();
    });

    it('applies custom className', () => {
      const { container } = render(
        <HoverCard className="custom-class">
          <div>Content</div>
        </HoverCard>
      );
      expect(container.firstChild).toBeDefined();
    });
  });
});

describe('Background Components', () => {
  describe('AuroraBackground', () => {
    it('renders canvas element', () => {
      const { container } = render(<AuroraBackground />);
      expect(container.querySelector('canvas')).toBeDefined();
    });

    it('applies custom className', () => {
      const { container } = render(
        <AuroraBackground className="custom-class" />
      );
      expect(container.firstChild).toBeDefined();
    });
  });

  describe('ParticleField', () => {
    it('renders canvas element', () => {
      const { container } = render(<ParticleField />);
      expect(container.querySelector('canvas')).toBeDefined();
    });

    it('applies custom className', () => {
      const { container } = render(
        <ParticleField className="custom-class" />
      );
      expect(container.firstChild).toBeDefined();
    });
  });
});
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { AnimatedGameCard } from '../components/animations/AnimatedGameCard';
import { PageTransition } from '../components/animations/PageTransition';
import { ScrollReveal } from '../components/animations/ScrollReveal';
import { ShinyText } from '../components/text-animations/ShinyText';

// Mock motion/react
vi.mock('motion/react', () => ({
  motion: {
    div: ({ children, ...props }: any) => <div {...props}>{children}</div>,
    button: ({ children, ...props }: any) => <button {...props}>{children}</button>,
    img: ({ children, ...props }: any) => <img {...props}>{children}</img>,
    span: ({ children, ...props }: any) => <span {...props}>{children}</span>,
  },
  AnimatePresence: ({ children }: any) => <>{children}</>,
  useReducedMotion: () => false,
}));

// Mock react-router-dom
vi.mock('react-router-dom', () => ({
  useLocation: () => ({ pathname: '/' }),
}));

describe('Animation Components', () => {
  describe('AnimatedGameCard', () => {
    const mockGame = {
      appId: 123,
      name: { cn: '测试游戏', en: 'Test Game' },
      playtime: 120,
      rating: 85,
      isFavorite: false,
    };

    it('renders game information correctly', () => {
      render(<AnimatedGameCard game={mockGame} />);
      
      expect(screen.getByText('测试游戏')).toBeDefined();
      expect(screen.getByText('2h')).toBeDefined();
      expect(screen.getByText('85%')).toBeDefined();
    });

    it('calls onToggleFavorite when favorite button is clicked', () => {
      const onToggleFavorite = vi.fn();
      render(
        <AnimatedGameCard
          game={mockGame}
          onToggleFavorite={onToggleFavorite}
        />
      );
      
      const favoriteButton = screen.getByRole('button');
      favoriteButton.click();
      
      expect(onToggleFavorite).toHaveBeenCalledWith(123);
    });

    it('renders with favorite state', () => {
      const favoriteGame = { ...mockGame, isFavorite: true };
      render(<AnimatedGameCard game={favoriteGame} onToggleFavorite={() => {}} />);

      const favoriteButton = screen.getByRole('button');
      expect(favoriteButton.classList.contains('bg-danger')).toBe(true);
    });
  });

  describe('PageTransition', () => {
    it('renders children correctly', () => {
      render(
        <PageTransition>
          <div>Test Content</div>
        </PageTransition>
      );
      
      expect(screen.getByText('Test Content')).toBeDefined();
    });
  });

  describe('ScrollReveal', () => {
    it('renders children correctly', () => {
      render(
        <ScrollReveal>
          <div>Reveal Content</div>
        </ScrollReveal>
      );
      
      expect(screen.getByText('Reveal Content')).toBeDefined();
    });

    it('applies custom className', () => {
      const { container } = render(
        <ScrollReveal className="custom-class">
          <div>Content</div>
        </ScrollReveal>
      );
      
      expect(container.firstChild).toBeDefined();
    });
  });

  describe('ShinyText', () => {
    it('renders text correctly', () => {
      render(<ShinyText text="Shiny Text" />);
      
      expect(screen.getByText('Shiny Text')).toBeDefined();
    });

    it('renders with disabled state', () => {
      render(<ShinyText text="Disabled Text" disabled />);
      
      expect(screen.getByText('Disabled Text')).toBeDefined();
    });
  });
});
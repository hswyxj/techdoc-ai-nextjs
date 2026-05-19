import type { Config } from 'tailwindcss'
const config: Config = {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}', './lib/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        parchment: '#f5f4ed',
        ivory: '#faf9f5',
        'warm-sand': '#e8e6dc',
        terracotta: '#c96442',
        coral: '#d97757',
        'near-black': '#141413',
        'dark-surface': '#30302e',
        'charcoal-warm': '#4d4c48',
        'olive-gray': '#5e5d59',
        'stone-gray': '#87867f',
        'dark-warm': '#3d3d3a',
        'warm-silver': '#b0aea5',
        'border-cream': '#f0eee6',
        'border-warm': '#e8e6dc',
        'border-dark': '#30302e',
        'error-crimson': '#b53333',
        'focus-blue': '#3898ec',
        'status-gold': '#c9a24d',
        'status-purple': '#a78bfa',
        'status-green': '#22c55e',
      },
      fontFamily: {
        serif: ['var(--font-serif-sc)', 'Georgia', 'serif'],
        sans: ['var(--font-sans-sc)', 'var(--font-inter)', 'system-ui', 'sans-serif'],
        mono: ['Menlo', 'monospace'],
      },
      borderRadius: {
        comfortable: '8px',
        generous: '12px',
        featured: '16px',
        hero: '32px',
      },
      boxShadow: {
        ring: '0px 0px 0px 1px #d1cfc5',
        'ring-subtle': '0px 0px 0px 1px #dedc01',
        'ring-deep': '0px 0px 0px 1px #c2c0b6',
        whisper: 'rgba(0,0,0,0.05) 0px 4px 24px',
        'ring-terracotta': '0px 0px 0px 1px #c96442',
      },
      lineHeight: {
        'serif-tight': '1.10',
        'serif-normal': '1.20',
        'serif-relaxed': '1.30',
        'body-relaxed': '1.60',
      },
    },
  },
  plugins: [],
}
export default config

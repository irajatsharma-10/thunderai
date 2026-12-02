export const reactStarterTemplate = `<boltArtifact id="project-import" title="Project Files">
<boltAction type="file" filePath="package.json">
{
  "name": "thunder-react-app",
  "private": true,
  "version": "0.0.0",
  "type": "module",
  "scripts": {
    "dev": "vite --host 0.0.0.0",
    "build": "vite build"
  },
  "dependencies": {
    "clsx": "2.1.1",
    "framer-motion": "11.18.2",
    "lucide-react": "0.473.0",
    "react": "19.2.0",
    "react-dom": "19.2.0",
    "react-router-dom": "7.9.4",
    "sonner": "2.0.7",
    "tailwind-merge": "2.6.0"
  },
  "devDependencies": {
    "postcss": "8.4.49",
    "tailwindcss": "3.4.17",
    "vite": "6.0.7"
  }
}
</boltAction>
<boltAction type="file" filePath="index.html">
<!doctype html>
<html lang="en" class="scroll-smooth">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Thunder AI</title>
    <!-- Fonts: change together with fontFamily in tailwind.config.js -->
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;600;700&family=DM+Sans:wght@400;500;700&display=swap" rel="stylesheet">
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
</boltAction>
<boltAction type="file" filePath="tsconfig.json">
{
  "compilerOptions": {
    "target": "ES2022",
    "useDefineForClassFields": true,
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "allowJs": false,
    "skipLibCheck": true,
    "esModuleInterop": true,
    "allowSyntheticDefaultImports": true,
    "strict": true,
    "module": "ESNext",
    "moduleResolution": "bundler",
    "resolveJsonModule": true,
    "isolatedModules": true,
    "noEmit": true,
    "jsx": "react-jsx",
    "baseUrl": ".",
    "paths": {
      "@/*": ["./src/*"]
    }
  },
  "include": ["src"],
  "exclude": ["node_modules"]
}
</boltAction>
<boltAction type="file" filePath="vite.config.ts">
import { defineConfig } from 'vite'
import { fileURLToPath, URL } from 'node:url'

// No React plugin on purpose: esbuild compiles JSX natively, which removes ~40
// Babel packages from the install and keeps the in-browser install fast.
export default defineConfig({
  esbuild: { jsx: 'automatic' },
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
})
</boltAction>
<boltAction type="file" filePath="tailwind.config.js">
/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      // Colors come from CSS variables in src/index.css. Change the palette there.
      colors: {
        background: "rgb(var(--background) / <alpha-value>)",
        foreground: "rgb(var(--foreground) / <alpha-value>)",
        surface: "rgb(var(--surface) / <alpha-value>)",
        primary: { DEFAULT: "rgb(var(--primary) / <alpha-value>)", foreground: "rgb(var(--primary-foreground) / <alpha-value>)" },
        accent: { DEFAULT: "rgb(var(--accent) / <alpha-value>)", foreground: "rgb(var(--accent-foreground) / <alpha-value>)" },
        muted: { DEFAULT: "rgb(var(--muted) / <alpha-value>)", foreground: "rgb(var(--muted-foreground) / <alpha-value>)" },
        border: "rgb(var(--border) / <alpha-value>)",
        success: "rgb(var(--success) / <alpha-value>)",
        warning: "rgb(var(--warning) / <alpha-value>)",
        danger: "rgb(var(--danger) / <alpha-value>)",
      },
      borderRadius: { DEFAULT: "var(--radius)" },
      fontFamily: {
        display: ['Space Grotesk', 'sans-serif'],
        body: ['DM Sans', 'sans-serif'],
      },
      animation: {
        float: 'float 6s ease-in-out infinite',
        reveal: 'reveal 0.8s cubic-bezier(0.16, 1, 0.3, 1) forwards',
      },
      keyframes: {
        float: { '0%, 100%': { transform: 'translateY(0)' }, '50%': { transform: 'translateY(-12px)' } },
        reveal: { '0%': { opacity: '0', transform: 'translateY(20px)' }, '100%': { opacity: '1', transform: 'translateY(0)' } },
      },
    },
  },
  plugins: [],
}
</boltAction>
<boltAction type="file" filePath="postcss.config.js">
export default {
  plugins: {
    tailwindcss: {},
  },
}
</boltAction>
<boltAction type="file" filePath="src/vite-env.d.ts">
/// <reference types="vite/client" />
</boltAction>
<boltAction type="file" filePath="src/lib/utils.ts">
import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
</boltAction>
<boltAction type="file" filePath="src/hooks/useScrollReveal.ts">
import { useEffect, useRef } from 'react'

/**
 * Attaches an IntersectionObserver to the returned ref.
 * When the element enters the viewport, the 'revealed' class is added,
 * which triggers the CSS transition defined on .reveal-on-scroll in index.css.
 */
export function useScrollReveal(threshold = 0.1) {
  const ref = useRef<HTMLElement>(null)
  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('revealed')
          observer.unobserve(entry.target)
        }
      },
      { threshold }
    )
    if (ref.current) observer.observe(ref.current)
    return () => observer.disconnect()
  }, [])
  return ref
}
</boltAction>
<boltAction type="file" filePath="src/main.tsx">
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App'
import './index.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
)
</boltAction>
<boltAction type="file" filePath="src/pages/NotFound.tsx">
import { Link } from 'react-router-dom'

export default function NotFound() {
  return (
    <main className="min-h-screen flex items-center justify-center p-6 bg-background text-foreground font-body">
      <div className="max-w-md w-full text-center">
        <h1 className="text-3xl font-bold tracking-tight mb-2">Page not found</h1>
        <p className="text-muted-foreground leading-relaxed mb-6">
          That route doesn't exist yet.
        </p>
        <Link to="/" className="underline underline-offset-4 hover:text-primary transition-colors">
          Back to home
        </Link>
      </div>
    </main>
  )
}
</boltAction>
<boltAction type="file" filePath="src/App.tsx">
import { Routes, Route } from 'react-router-dom'
import { Toaster } from 'sonner'
import { Zap } from 'lucide-react'
import { cn } from '@/lib/utils'
import NotFound from './pages/NotFound'

function Home() {
  return (
    <main className="min-h-screen flex items-center justify-center p-6 bg-background text-foreground font-body">
      <div className="max-w-md w-full p-8 rounded-2xl border border-border bg-surface">
        <div className="flex items-center gap-2 mb-2">
          <Zap className="w-6 h-6 text-primary" />
          <h1 className="text-3xl font-display font-bold tracking-tight">Thunder AI</h1>
        </div>
        <p className={cn('text-muted-foreground leading-relaxed')}>
          Describe what you want to build, and we'll scaffold it here.
        </p>
      </div>
    </main>
  )
}

export default function App() {
  return (
    <>
      <Toaster position="top-center" richColors />
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </>
  )
}
</boltAction>
<boltAction type="file" filePath="src/index.css">
@tailwind base;
@tailwind components;
@tailwind utilities;

/* Design tokens as space-separated RGB channels ("31 79 216"), so opacity
   modifiers like bg-primary/10 work. Change these values to restyle the app.
   Use them through Tailwind classes: bg-background, text-primary, border-border… */
:root {
  --background: 250 250 247;
  --foreground: 22 24 29;
  --surface: 255 255 255;
  --primary: 31 79 216;
  --primary-foreground: 255 255 255;
  --accent: 242 179 61;
  --accent-foreground: 22 24 29;
  --muted: 240 239 234;
  --muted-foreground: 93 98 112;
  --border: 228 226 218;
  --success: 18 128 92;
  --warning: 183 121 31;
  --danger: 194 54 43;
  --radius: 0.75rem;
}

body {
  background-color: rgb(var(--background));
  color: rgb(var(--foreground));
  overflow-x: hidden;
  -webkit-font-smoothing: antialiased;
}

.gradient-text {
  background: linear-gradient(to right, rgb(var(--primary)), rgb(var(--accent)));
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
}

/* Pair with the useScrollReveal hook. */
.reveal-on-scroll { opacity: 0; transform: translateY(20px); transition: all 0.8s cubic-bezier(0.16, 1, 0.3, 1); }
.reveal-on-scroll.revealed { opacity: 1; transform: translateY(0); }

@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation: none !important; transition: none !important; }
  .reveal-on-scroll { opacity: 1; transform: none; }
}
</boltAction>
<boltAction type="file" filePath=".gitignore">
node_modules
dist
.vite
*.log
</boltAction>
</boltArtifact>`;
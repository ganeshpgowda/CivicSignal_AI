import { ArrowRight, Radio } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Button } from '../ui/Button'
import { ThemeToggle } from '../ui/ThemeToggle'

export function PublicNav() {
  return (
    <header className="sticky top-0 z-30 px-4 pt-4 sm:px-6 lg:px-8">
      <div className="liquid-glass mx-auto flex h-16 max-w-7xl items-center justify-between rounded-full px-4 sm:px-6">
        <Link to="/" className="flex items-center gap-2.5">
          <div className="liquid-btn-primary flex h-9 w-9 items-center justify-center rounded-full text-white">
            <Radio className="h-4 w-4" />
          </div>
          <div>
            <span className="block font-display text-sm font-bold tracking-tight text-slate-900">
              CivicSignal AI
            </span>
            <span className="hidden text-[10px] font-semibold tracking-wider text-indigo-500 uppercase sm:block">
              Infrastructure Intelligence
            </span>
          </div>
        </Link>

        <nav className="hidden items-center gap-7 text-sm font-medium text-slate-700 md:flex">
          <a href="#capabilities" className="transition-colors hover:text-indigo-600">
            Capabilities
          </a>
          <a href="#intelligence" className="transition-colors hover:text-indigo-600">
            Intelligence Engine
          </a>
          <Link to="/guide" className="transition-colors hover:text-indigo-600">
            Guide
          </Link>
        </nav>

        <div className="flex items-center gap-2">
          <ThemeToggle />
          <Link to="/login?role=citizen">
            <Button variant="ghost" size="sm">
              Citizen Login
            </Button>
          </Link>
          <Link to="/login?role=admin">
            <Button size="sm">
              Admin Login
              <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </Link>
        </div>
      </div>
    </header>
  )
}

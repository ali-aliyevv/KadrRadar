/**
 * Gündüz / gecə rejimi düyməsi. Seçim localStorage-da saxlanılır; ilk girişdə sistemin (OS) teması götürülür.
 * Rənglər CSS dəyişənləri ilə idarə olunduğu üçün <html> elementinə "dark" sinfi əlavə etmək kifayətdir.
 */
import { Moon, Sun } from 'lucide-react'
import { useState } from 'react'

const isDark = () => document.documentElement.classList.contains('dark')

export default function ThemeToggle({ className = '' }) {
  const [dark, setDark] = useState(isDark)

  function toggle() {
    const next = !dark
    document.documentElement.classList.toggle('dark', next)
    try {
      localStorage.setItem('theme', next ? 'dark' : 'light')
    } catch {
      /* gizli rejimdə localStorage əlçatan olmaya bilər */
    }
    setDark(next)
  }

  const label = dark ? 'Gündüz rejiminə keç' : 'Gecə rejiminə keç'
  return (
    <button
      type="button"
      onClick={toggle}
      className={`rounded-md p-2 text-ink-2 hover:bg-slate-100 hover:text-ink ${className}`}
      title={label}
      aria-label={label}
      aria-pressed={dark}
    >
      {dark ? <Sun size={18} /> : <Moon size={18} />}
    </button>
  )
}

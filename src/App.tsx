import { useEffect } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { runWhenIdle, syncPublicData } from './lib/localData'
import { Admin } from './pages/Admin'
import { Home } from './pages/Home'
import { Notes } from './pages/Notes'

export default function App() {
  useEffect(() => {
    return runWhenIdle(() => {
      void syncPublicData()
    })
  }, [])

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/notes" element={<Notes />} />
        <Route path="/admin" element={<Admin />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  )
}

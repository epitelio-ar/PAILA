// Punto de entrada de la interfaz: monta la app de React en la ventana.
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { JobsProvider } from './jobs'
import { ProfileProvider } from './profile'
import { cuidarDobleToque, iniciarCabina, iniciarEstilo, leerEstilo } from '@paila/diseno'
import './styles/index.css'
import { marcaArranque } from './arranque'
import { vigilarAudios, vigilarSaltos } from './audioCambio'
import { revisarAlAbrir } from './bitperfect'
import { adelantarPedidos } from './hooks/useLibrary'

marcaArranque('js') // el código de la interfaz ya cargó
adelantarPedidos()
vigilarAudios() // todos los reproductores: si lo que suena cambió o ya no está
vigilarSaltos() // y si no pudieron saltar a un lugar: el tema no está roto
void revisarAlAbrir() // la alta fidelidad elegida: si su aparato no está, por la salida normal y sin cartel

cuidarDobleToque() // un doble clic en una fila vale por la que se tocó primero

iniciarCabina() // el modo cabina, como quedó la última vez
iniciarEstilo() // el estilo (actual o historieta), y se lo deja a NAPIA
void window.paila.setEstilo(leerEstilo())

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ProfileProvider><JobsProvider><App /></JobsProvider></ProfileProvider>
  </StrictMode>,
)

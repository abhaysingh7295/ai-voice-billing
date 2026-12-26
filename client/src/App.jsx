import { useEffect, useState } from 'react'
import { ChevronRight, LogOut } from 'lucide-react'
import ProductsPage from './features/catalog/ProductsPage.jsx'
import PosPage from './features/billing/PosPage.jsx'
import SalesHistoryPage from './features/sales/SalesHistoryPage.jsx'
import ShopSettingsPage from './features/inventory/ShopSettingsPage.jsx'
import PurchasesPage from './features/purchases/PurchasesPage.jsx'
import AuthPage from './features/auth/AuthPage.jsx'
import UserManagementPage from './features/auth/UserManagementPage.jsx'
import AccountPage from './features/auth/AccountPage.jsx'
import PartiesPage from './features/contacts/PartiesPage.jsx'
import InvoiceArchive from './features/archive/InvoiceArchive.jsx'
import Sidebar from './layout/Sidebar.jsx'
import { VoiceControls, VoicePanel } from './features/voice/VoicePanel.jsx'
import { useVoiceCommand } from './features/voice/useVoiceCommand.js'
import { requestJson } from './shared/api.js'

export default function App() {
  const [user, setUser] = useState(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [authStatus, setAuthStatus] = useState({ setupRequired: false, setupAvailable: false })
  const [authError, setAuthError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    requestJson('/api/auth/me', { signal })
      .then(result => { if (!signal.aborted) setUser(result.user) })
      .catch(async () => {
        if (signal.aborted) return
        try {
          const status = await requestJson('/api/auth/status', { signal })
          if (!signal.aborted) setAuthStatus(status)
        } catch (error) {
          if (!signal.aborted) setAuthError(error.message)
        }
      })
      .finally(() => { if (!signal.aborted) setAuthLoading(false) })
    return () => controller.abort()
  }, [])

  if (authLoading) return <main className="auth-shell"><section className="auth-card">Checking secure session…</section></main>
  if (!user) return <AuthPage {...authStatus} initialError={authError} onAuthenticated={setUser} />
  return <Workspace user={user} onSignOut={() => setUser(null)} />
}

function Workspace({ user, onSignOut }) {
  const [activePage, setActivePage] = useState(user.role === 'Cashier' ? 'Billing' : 'Sales History')
  const [draftProposal, setDraftProposal] = useState(null)
  const command = useVoiceCommand(activePage)
  const manager = user.role !== 'Cashier'
  const owner = user.role === 'Owner/Admin'

  async function logout() {
    await fetch('/api/auth/logout', { method: 'POST' }).catch(() => {})
    onSignOut()
  }

  function renderPage() {
    switch (activePage) {
      case 'Billing':
        return <PosPage owner={owner} voiceControls={<VoiceControls command={command} />}
          onTypeCommand={command.voice === 'idle' && !command.interpreting ? command.openCommandEditor : null}
          voiceProposal={draftProposal} onVoiceProposalLoaded={setDraftProposal} />
      case 'Products': return <ProductsPage />
      case 'Customers': return <PartiesPage kind="customers" canManage={manager} />
      case 'Suppliers': return manager && <PartiesPage kind="suppliers" />
      case 'Inventory': return manager && <ShopSettingsPage key="inventory" inventoryOnly />
      case 'Purchases': return manager && <PurchasesPage />
      case 'Settings': return owner && <ShopSettingsPage />
      case 'Users': return owner && <UserManagementPage currentUser={user} />
      case 'Account': return <AccountPage />
      case 'Archive': return manager && <InvoiceArchive command={command} setActivePage={setActivePage} />
      default:
        return <SalesHistoryPage user={user} onArchive={() => setActivePage('Archive')} onBilling={() => setActivePage('Billing')} />
    }
  }

  return <div className="app-shell">
    <Sidebar user={user} activePage={activePage} setActivePage={setActivePage} logout={logout} />
    <main className="main-area">
      <header className="topbar">
        <div className="breadcrumbs">Grocery shop <ChevronRight size={14} /> <span>{activePage}</span></div>
        <div className="top-actions">
          <span>{user.displayName} · {user.role}</span>
          <button className="icon-button" aria-label="Sign out" title="Sign out" onClick={logout}><LogOut size={17} /></button>
        </div>
      </header>
      <div className="page-content">{renderPage()}</div>
    </main>
    {['Sales History', 'Archive', 'Billing'].includes(activePage) &&
      <VoicePanel command={command} setActivePage={setActivePage} setDraftProposal={setDraftProposal} />}
  </div>
}

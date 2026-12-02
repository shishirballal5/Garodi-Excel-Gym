import { useCallback, useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { GoldBtn } from '@/components/shared'
import { Avatar, Modal, PageHeading, Panel, labelCls } from '@/components/dash'
import { MEMBERS as SAMPLE_MEMBERS } from '@/data/gymData'
import { api, ApiError, getUser, hasPermission } from '@/lib/api'

interface MemberSummary {
  id: string
  memberCode: string
  fullName: string
  phone: string
  email: string | null
  joinedOn: string
  status: 'ACTIVE' | 'SUSPENDED' | 'ARCHIVED'
  membershipStatus: 'ACTIVE' | 'FROZEN' | 'PENDING' | 'EXPIRED' | 'NONE'
  currentPlan: string | null
  membershipEndsOn: string | null
}

interface Page<T> {
  data: T[]
  meta: { page: number; pageSize: number; total: number }
}

const PAGE_SIZE = 25
const fmtDate = (d: string | null) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—')

function MembershipPill({ status }: { status: MemberSummary['membershipStatus'] }) {
  const map: Record<MemberSummary['membershipStatus'], [string, string]> = {
    ACTIVE: ['Active', 'bg-emerald-400/10 text-emerald-300 ring-emerald-400/25'],
    PENDING: ['Starts soon', 'bg-sky-400/10 text-sky-300 ring-sky-400/25'],
    FROZEN: ['Frozen', 'bg-indigo-400/10 text-indigo-300 ring-indigo-400/25'],
    EXPIRED: ['Expired', 'bg-red-400/10 text-red-300 ring-red-400/25'],
    NONE: ['No plan yet', 'bg-white/5 text-gray-400 ring-white/10'],
  }
  const [label, cls] = map[status]
  return <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 whitespace-nowrap ${cls}`}>{label}</span>
}

/** Admin › Members, backed by the API. Shows faded sample rows only while the gym has no members yet. */
export default function LiveMembers() {
  const canCreate = hasPermission(getUser(), 'members.create')
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [result, setResult] = useState<Page<MemberSummary> | null>(null)
  const [error, setError] = useState('')
  const [showForm, setShowForm] = useState(false)
  const [created, setCreated] = useState<{ memberCode: string; fullName: string; temporaryPassword: string } | null>(null)

  // Debounce typing so every keystroke doesn't hit the API.
  useEffect(() => {
    const t = setTimeout(() => {
      setQuery(search.trim())
      setPage(1)
    }, 300)
    return () => clearTimeout(t)
  }, [search])

  const load = useCallback(async () => {
    setError('')
    try {
      const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE), sort: '-joined' })
      if (query) params.set('search', query)
      setResult(await api<Page<MemberSummary>>(`/admin/members?${params}`))
    } catch (ex) {
      setError(ex instanceof ApiError ? ex.message : 'Could not load members')
    }
  }, [page, query])

  useEffect(() => {
    void load()
  }, [load])

  const total = result?.meta.total ?? 0
  const empty = result !== null && total === 0 && !query
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  return (
    <div>
      <PageHeading eyebrow="Roster" title="MEMBERS" accent={result ? `(${total})` : ''}
        action={canCreate ? <GoldBtn onClick={() => setShowForm(true)}>+ Add Member</GoldBtn> : undefined} />

      <div className="relative max-w-sm mb-5">
        <svg className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-500" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
          <circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" />
        </svg>
        <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search by name, Member ID, phone..." className="input-gold" style={{ paddingLeft: 38 }} />
      </div>

      {error && <p className="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">{error}</p>}

      {empty && (
        <div className="mb-4 flex items-start gap-3 rounded-2xl border border-amber-400/25 bg-amber-400/[0.06] px-4 py-3">
          <span className="mt-0.5 rounded-full bg-amber-400/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.2em] text-amber-300" style={{ fontFamily: 'JetBrains Mono' }}>Sample</span>
          <p className="text-xs text-amber-100/80 leading-relaxed">No members have been added yet. The faded rows below are sample data showing how the list will look; they disappear as soon as you add your first member.</p>
        </div>
      )}

      <Panel className="!p-0 overflow-hidden">
        <div className="overflow-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-white/5 bg-white/[0.02]">
                {['Member', 'Phone', 'Plan', 'Joined', 'Ends on', 'Membership', 'Account'].map(h => (
                  <th key={h} className="text-left px-5 py-4 text-[10px] uppercase tracking-[0.2em] text-gray-500 font-semibold whitespace-nowrap" style={{ fontFamily: 'JetBrains Mono' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {result === null && (
                <tr><td colSpan={7} className="px-5 py-12 text-center text-gray-500 text-sm">Loading members…</td></tr>
              )}
              {result?.data.map((m, i) => (
                <motion.tr key={m.id} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.02 }}
                  className="border-b border-white/[0.04] hover:bg-gold/[0.04] transition-colors">
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-3">
                      <Avatar name={m.fullName} size={34} />
                      <div>
                        <p className="text-white font-semibold whitespace-nowrap">{m.fullName}</p>
                        <p className="text-gold text-[11px]" style={{ fontFamily: 'JetBrains Mono' }}>{m.memberCode}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-5 py-3 text-gray-400 text-xs whitespace-nowrap" style={{ fontFamily: 'JetBrains Mono' }}>{m.phone}</td>
                  <td className="px-5 py-3 text-gray-200 text-xs whitespace-nowrap">{m.currentPlan ?? '—'}</td>
                  <td className="px-5 py-3 text-gray-500 text-xs whitespace-nowrap">{fmtDate(m.joinedOn)}</td>
                  <td className="px-5 py-3 text-gray-500 text-xs whitespace-nowrap">{fmtDate(m.membershipEndsOn)}</td>
                  <td className="px-5 py-3"><MembershipPill status={m.membershipStatus} /></td>
                  <td className="px-5 py-3 text-xs">
                    <span className={m.status === 'ACTIVE' ? 'text-gray-400' : 'text-red-300'}>{m.status.charAt(0) + m.status.slice(1).toLowerCase()}</span>
                  </td>
                </motion.tr>
              ))}
              {empty && SAMPLE_MEMBERS.map(m => (
                <tr key={m.id} className="border-b border-white/[0.04] opacity-40">
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-3">
                      <Avatar name={m.name} size={34} />
                      <div>
                        <p className="text-white font-semibold whitespace-nowrap">{m.name} <span className="ml-1 rounded bg-amber-400/20 px-1.5 py-0.5 text-[9px] uppercase tracking-wider text-amber-300">Sample</span></p>
                        <p className="text-gold text-[11px]" style={{ fontFamily: 'JetBrains Mono' }}>{m.id}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-5 py-3 text-gray-400 text-xs" style={{ fontFamily: 'JetBrains Mono' }}>{m.phone}</td>
                  <td className="px-5 py-3 text-gray-200 text-xs">{m.plan}</td>
                  <td className="px-5 py-3 text-gray-500 text-xs">{fmtDate(m.joined)}</td>
                  <td className="px-5 py-3 text-gray-500 text-xs">{fmtDate(m.expiry)}</td>
                  <td className="px-5 py-3"><MembershipPill status={m.status === 'Active' ? 'ACTIVE' : 'EXPIRED'} /></td>
                  <td className="px-5 py-3 text-xs text-gray-400">Active</td>
                </tr>
              ))}
              {result && total === 0 && query && (
                <tr><td colSpan={7} className="px-5 py-12 text-center text-gray-500 text-sm">No members match “{query}”.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </Panel>

      {pages > 1 && (
        <div className="mt-4 flex items-center justify-end gap-3 text-xs text-gray-400">
          <button disabled={page <= 1} onClick={() => setPage(p => p - 1)} className="rounded-full px-3 py-1.5 ring-1 ring-white/10 disabled:opacity-30 hover:ring-gold/50">← Prev</button>
          <span style={{ fontFamily: 'JetBrains Mono' }}>Page {page} / {pages}</span>
          <button disabled={page >= pages} onClick={() => setPage(p => p + 1)} className="rounded-full px-3 py-1.5 ring-1 ring-white/10 disabled:opacity-30 hover:ring-gold/50">Next →</button>
        </div>
      )}

      <AnimatePresence>
        {showForm && (
          <AddMemberModal
            onClose={() => setShowForm(false)}
            onCreated={c => {
              setShowForm(false)
              setCreated(c)
              setPage(1)
              void load()
            }}
          />
        )}
        {created && (
          <Modal onClose={() => setCreated(null)}>
            <h3 className="text-2xl font-black text-chrome mb-2" style={{ fontFamily: 'Oswald' }}>MEMBER ADDED</h3>
            <p className="text-sm text-gray-400 mb-6">Give these login details to <span className="text-white font-semibold">{created.fullName}</span>. The password is shown only once and must be changed at first login.</p>
            <div className="space-y-3 mb-6">
              {[['Member ID', created.memberCode], ['Temporary password', created.temporaryPassword]].map(([k, v]) => (
                <div key={k} className="flex items-center justify-between rounded-xl bg-white/[0.04] ring-1 ring-white/10 px-4 py-3">
                  <span className="text-[10px] uppercase tracking-[0.25em] text-gray-500" style={{ fontFamily: 'JetBrains Mono' }}>{k}</span>
                  <span className="text-gold text-lg font-semibold select-all" style={{ fontFamily: 'JetBrains Mono' }}>{v}</span>
                </div>
              ))}
            </div>
            <GoldBtn onClick={() => setCreated(null)}>Done</GoldBtn>
          </Modal>
        )}
      </AnimatePresence>
    </div>
  )
}

function AddMemberModal({ onClose, onCreated }: { onClose: () => void; onCreated: (c: { memberCode: string; fullName: string; temporaryPassword: string }) => void }) {
  const [form, setForm] = useState({ fullName: '', phone: '', email: '' })
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setSaving(true)
    try {
      const body: Record<string, string> = { fullName: form.fullName, phone: form.phone }
      if (form.email.trim()) body.email = form.email.trim()
      const res = await api<{ member: { memberCode: string; fullName: string }; temporaryPassword: string }>('/admin/members', { method: 'POST', body: JSON.stringify(body) })
      onCreated({ memberCode: res.member.memberCode, fullName: res.member.fullName, temporaryPassword: res.temporaryPassword })
    } catch (ex) {
      const details = ex instanceof ApiError && Array.isArray(ex.details) ? ` (${ex.details.join('; ')})` : ''
      setError(ex instanceof ApiError ? `${ex.message}${details}` : 'Could not add the member')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal onClose={onClose}>
      <div className="flex items-center justify-between mb-6">
        <h3 className="text-2xl font-black text-chrome" style={{ fontFamily: 'Oswald' }}>ADD NEW MEMBER</h3>
        <button onClick={onClose} className="w-8 h-8 rounded-full bg-white/5 text-gray-400 hover:text-white hover:bg-white/10">✕</button>
      </div>
      <form onSubmit={submit} className="space-y-4">
        {([
          { key: 'fullName', label: 'Full Name', ph: 'Member full name', required: true },
          { key: 'phone', label: 'Phone Number', ph: '10-digit mobile', required: true },
          { key: 'email', label: 'Email (optional)', ph: 'name@example.com', required: false },
        ] as const).map(f => (
          <div key={f.key}>
            <label className={labelCls} style={{ fontFamily: 'JetBrains Mono' }}>{f.label}</label>
            <input required={f.required} value={form[f.key]} onChange={e => setForm(p => ({ ...p, [f.key]: e.target.value }))} placeholder={f.ph} className="input-gold" />
          </div>
        ))}
        <p className="text-[11px] text-gray-500">The Member ID is generated automatically. Plans are added when the member pays.</p>
        {error && <p className="text-red-300 text-xs border border-red-500/20 rounded-lg p-3">✕ {error}</p>}
        <div className="flex gap-3 pt-2">
          <GoldBtn type="submit" className={saving ? 'opacity-60 pointer-events-none' : ''}>{saving ? 'Saving…' : 'Add Member'}</GoldBtn>
          <GoldBtn outline onClick={onClose}>Cancel</GoldBtn>
        </div>
      </form>
    </Modal>
  )
}

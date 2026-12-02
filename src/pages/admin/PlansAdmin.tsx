import { useCallback, useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { GoldBtn } from '@/components/shared'
import { Modal, PageHeading, labelCls } from '@/components/dash'
import { api, ApiError } from '@/lib/api'

export interface Plan {
  id: string
  code: string
  name: string
  durationDays: number
  price: string
  tax: { rate: string; inclusive: boolean; sacCode: string | null; taxableValue: string; gstAmount: string }
  features: string[]
  isActive: boolean
  isPopular: boolean
  displayOrder: number
  version: number
}

const inr = (v: string) => `₹${Number(v).toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`

/** Admin › Plans: live plans from the API. Edits apply to future purchases only; past memberships keep their price. */
export default function PlansAdmin() {
  const [plans, setPlans] = useState<Plan[] | null>(null)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState<Plan | 'new' | null>(null)

  const load = useCallback(async () => {
    try {
      setPlans(await api<Plan[]>('/admin/plans'))
    } catch (ex) {
      setError(ex instanceof ApiError ? ex.message : 'Could not load plans')
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  return (
    <div>
      <PageHeading eyebrow="Pricing" title="MEMBERSHIP" accent="PLANS" action={<GoldBtn onClick={() => setEditing('new')}>+ New Plan</GoldBtn>} />
      <p className="text-sm text-gray-400 -mt-4 mb-6 max-w-2xl">
        Prices are what members pay. Changes apply to new purchases only: every existing membership keeps the plan name, price and tax it was bought with.
      </p>
      {error && <p className="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">{error}</p>}
      {plans === null && !error && <p className="text-gray-500 text-sm">Loading plans…</p>}

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
        {plans?.map((p, i) => (
          <motion.div key={p.id} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}
            className={`relative rounded-3xl p-6 ${p.isActive ? 'glass' : 'glass opacity-55'}`}>
            {p.isPopular && (
              <span className="absolute -top-3 left-6 rounded-full px-3 py-1 text-[10px] uppercase tracking-[0.2em] font-bold text-black"
                style={{ background: 'linear-gradient(180deg, #ffe08a, #f0b429)', fontFamily: 'JetBrains Mono' }}>Best Value</span>
            )}
            <div className="flex items-start justify-between mb-1">
              <h3 className="text-2xl font-black text-white" style={{ fontFamily: 'Oswald' }}>{p.name}</h3>
              {!p.isActive && <span className="rounded-full bg-red-400/10 ring-1 ring-red-400/25 px-2 py-0.5 text-[10px] text-red-300">Inactive</span>}
            </div>
            <p className="text-gray-500 text-xs mb-4" style={{ fontFamily: 'JetBrains Mono' }}>{p.code} · {p.durationDays} days</p>
            <p className="text-4xl font-black text-metal leading-none" style={{ fontFamily: 'Oswald' }}>{inr(p.price)}</p>
            <p className="text-[11px] text-gray-500 mt-2">
              {p.tax.inclusive ? 'Incl.' : '+'} {p.tax.rate}% GST · taxable {inr(p.tax.taxableValue)} · GST {inr(p.tax.gstAmount)}
            </p>
            <ul className="mt-4 space-y-1">
              {p.features.map(f => <li key={f} className="flex items-center gap-2 text-xs text-gray-300"><span className="text-gold">✓</span>{f}</li>)}
            </ul>
            <button onClick={() => setEditing(p)} className="mt-5 w-full rounded-full ring-1 ring-white/10 py-2 text-xs uppercase tracking-[0.15em] text-gray-300 hover:text-black hover:bg-gold hover:ring-gold transition-all" style={{ fontFamily: 'Oswald' }}>
              Edit plan
            </button>
          </motion.div>
        ))}
      </div>

      <AnimatePresence>
        {editing && (
          <PlanForm
            plan={editing === 'new' ? null : editing}
            onClose={() => setEditing(null)}
            onSaved={() => {
              setEditing(null)
              void load()
            }}
          />
        )}
      </AnimatePresence>
    </div>
  )
}

function PlanForm({ plan, onClose, onSaved }: { plan: Plan | null; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({
    code: plan?.code ?? '',
    name: plan?.name ?? '',
    durationDays: String(plan?.durationDays ?? 30),
    price: plan?.price ?? '',
    taxRate: plan?.tax.rate ?? '18.00',
    taxInclusive: plan?.tax.inclusive ?? true,
    features: (plan?.features ?? []).join('\n'),
    isActive: plan?.isActive ?? true,
    isPopular: plan?.isPopular ?? false,
    displayOrder: String(plan?.displayOrder ?? 0),
    reason: '',
  })
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setF(p => ({ ...p, [k]: e.target.type === 'checkbox' ? (e.target as HTMLInputElement).checked : e.target.value }))

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setSaving(true)
    const common = {
      name: f.name.trim(),
      durationDays: Number(f.durationDays),
      price: f.price.trim(),
      taxRate: f.taxRate.trim(),
      taxInclusive: f.taxInclusive,
      features: f.features.split('\n').map(s => s.trim()).filter(Boolean),
      isActive: f.isActive,
      isPopular: f.isPopular,
      displayOrder: Number(f.displayOrder),
    }
    try {
      if (plan) {
        await api(`/admin/plans/${plan.id}`, { method: 'PATCH', body: JSON.stringify({ ...common, version: plan.version, reason: f.reason }) })
      } else {
        await api('/admin/plans', { method: 'POST', body: JSON.stringify({ ...common, code: f.code.trim().toUpperCase() }) })
      }
      onSaved()
    } catch (ex) {
      const details = ex instanceof ApiError && Array.isArray(ex.details) ? ` (${ex.details.join('; ')})` : ''
      setError(ex instanceof ApiError ? `${ex.message}${details}` : 'Could not save the plan')
    } finally {
      setSaving(false)
    }
  }

  const input = (k: keyof typeof f, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div>
      <label className={labelCls} style={{ fontFamily: 'JetBrains Mono' }}>{label}</label>
      <input value={f[k] as string} onChange={set(k)} className="input-gold" {...props} />
    </div>
  )

  return (
    <Modal onClose={onClose} className="max-w-xl">
      <div className="flex items-center justify-between mb-6">
        <h3 className="text-2xl font-black text-chrome" style={{ fontFamily: 'Oswald' }}>{plan ? `EDIT ${plan.name.toUpperCase()}` : 'NEW PLAN'}</h3>
        <button onClick={onClose} className="w-8 h-8 rounded-full bg-white/5 text-gray-400 hover:text-white hover:bg-white/10">✕</button>
      </div>
      <form onSubmit={submit} className="space-y-4 max-h-[70vh] overflow-y-auto pr-1">
        <div className="grid grid-cols-2 gap-4">
          {!plan && input('code', 'Code', { required: true, placeholder: 'STUDENT_MONTHLY' })}
          {input('name', 'Name', { required: true })}
          {input('durationDays', 'Duration (days)', { required: true, type: 'number', min: 1 })}
          {input('price', 'Price paid by member (₹)', { required: true, placeholder: '900.00' })}
          {input('taxRate', 'GST rate (%)', { required: true })}
          {input('displayOrder', 'Display order', { type: 'number', min: 0 })}
        </div>
        <div>
          <label className={labelCls} style={{ fontFamily: 'JetBrains Mono' }}>Features (one per line)</label>
          <textarea value={f.features} onChange={set('features')} rows={4} className="input-gold" />
        </div>
        <div className="flex flex-wrap gap-5 text-sm text-gray-300">
          {([['taxInclusive', 'Price includes GST'], ['isActive', 'Available for purchase'], ['isPopular', 'Mark as “Best Value”']] as const).map(([k, label]) => (
            <label key={k} className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={f[k] as boolean} onChange={set(k)} className="accent-[#f0b429]" /> {label}
            </label>
          ))}
        </div>
        {plan && input('reason', 'Reason for this change (kept in the audit log)', { required: true, minLength: 3, placeholder: 'e.g. 2027 price revision' })}
        {error && <p className="text-red-300 text-xs border border-red-500/20 rounded-lg p-3">✕ {error}</p>}
        <div className="flex gap-3 pt-2">
          <GoldBtn type="submit" className={saving ? 'opacity-60 pointer-events-none' : ''}>{saving ? 'Saving…' : plan ? 'Save Changes' : 'Create Plan'}</GoldBtn>
          <GoldBtn outline onClick={onClose}>Cancel</GoldBtn>
        </div>
      </form>
    </Modal>
  )
}

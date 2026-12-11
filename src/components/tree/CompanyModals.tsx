import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  FileText,
  Layers,
  Receipt,
  Upload,
  UserPlus,
  UserX,
} from 'lucide-react'
import { Modal } from '../ui/Modal'
import { Button } from '../ui/Button'
import { Field, Input, Select, Textarea } from '../ui/Field'
import { Toggle } from '../ui/Toggle'
import { Badge } from '../ui/Badge'
import { useToast } from '../../context/ToastContext'
import { useData } from '../../context/DataContext'
import {
  createArea,
  createDeduction,
  createMember,
  lookupWhatsAppByEmailOrName,
  recordAbsence,
  recordCertificate,
  terminateMember,
} from '../../lib/services'
import { buildTerminationMessage } from '../../lib/messages'
import { parseCVFile } from '../../lib/cv'
import { downloadCertificate, printCertificate } from '../../lib/certificate'
import { isEmptyPhone, normalizeEcuadorPhone, openWhatsApp } from '../../lib/whatsapp'
import { formatMoney, formatMinutes , isTerminatedStatus} from '../../lib/utils'
import type {
  Area,
  CodeRequest,
  Company,
  CompanySettings,
  Deduction,
  Member,
  MemberGender,
  TerminationReason,
} from '../../lib/types'

export function AddAreaModal({
  open,
  onClose,
  company,
}: {
  open: boolean
  onClose: () => void
  company: Company
}) {
  const toast = useToast()
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (open) {
      setName('')
      setDescription('')
    }
  }, [open])

  const submit = async () => {
    if (!name.trim()) {
      toast.error('Nombre requerido', 'Escribe el nombre del área (Bodega, Ventas, Planta, Caja…).')
      return
    }
    setBusy(true)
    try {
      await createArea(company.id, name, description)
      toast.success('Área creada', `${name.trim()} ya forma parte de ${company.name}.`)
      onClose()
    } catch (error) {
      toast.error('No se pudo crear el área', error instanceof Error ? error.message : undefined)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Nueva área"
      description={`Agrega un área a ${company.name}. Ejemplos: Bodega, Ventas, Planta o Caja.`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button onClick={submit} loading={busy}>
            <Layers className="h-4 w-4" />
            Crear área
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Nombre del área" htmlFor="area-name">
          <Input
            id="area-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Ej. Bodega"
            autoFocus
          />
        </Field>
        <Field label="Descripción" hint="Opcional" htmlFor="area-desc">
          <Textarea
            id="area-desc"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="Responsabilidades o notas del área"
            rows={3}
          />
        </Field>
      </div>
    </Modal>
  )
}

export function AddMemberModal({
  open,
  onClose,
  company,
  areas,
  defaultAreaId,
}: {
  open: boolean
  onClose: () => void
  company: Company
  areas: Area[]
  defaultAreaId?: string
}) {
  const toast = useToast()
  const { getBundle, pendingForEmail } = useData()
  const bundle = getBundle(company.id)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [cedula, setCedula] = useState('')
  const [cargo, setCargo] = useState('')
  const [hourlyRate, setHourlyRate] = useState('')
  const [cvFileName, setCvFileName] = useState('')
  const [cvNote, setCvNote] = useState('')
  const [whatsappNote, setWhatsappNote] = useState('')
  const whatsappLookupKeyRef = useRef('')
  const [gender, setGender] = useState<MemberGender>('neutro')
  const [areaId, setAreaId] = useState(defaultAreaId ?? '')
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const [issued, setIssued] = useState<{
    code: string
    name: string
    email: string
    linked: number
  } | null>(null)
  const [copied, setCopied] = useState(false)

  const workerCount = bundle.members.filter((member) => !isTerminatedStatus(member.status)).length
  const matches = useMemo(() => {
    const normalized = email.trim().toLowerCase()
    if (!normalized) return [] as CodeRequest[]
    const merged = new Map<string, CodeRequest>()
    ;[...bundle.codeRequests, ...pendingForEmail(email)].forEach((request) => {
      if (request.status !== 'pending_area_match' && request.status !== 'held') return
      const requestMail = (request.workerEmail ?? request.email ?? '').trim().toLowerCase()
      if (requestMail !== normalized) return
      merged.set(request.id, request)
    })
    return [...merged.values()]
  }, [email, bundle.codeRequests, pendingForEmail])

  useEffect(() => {
    if (open) {
      setName('')
      setEmail('')
      setPhone('')
      setCedula('')
      setCargo('')
      setHourlyRate('')
      setCvFileName('')
      setCvNote('')
      setWhatsappNote('')
      whatsappLookupKeyRef.current = ''
      setGender('neutro')
      setAreaId(defaultAreaId ?? areas[0]?.id ?? '')
      setNotes('')
      setIssued(null)
      setCopied(false)
    }
  }, [open, defaultAreaId, areas])

  const handleCV = async (file: File | undefined) => {
    if (!file) return
    setCvFileName(file.name)
    try {
      const parsed = await parseCVFile(file)
      let filled = 0
      if (parsed.name) { setName(parsed.name); filled += 1 }
      if (parsed.email) { setEmail(parsed.email); filled += 1 }
      // parseCVFile ya normaliza el móvil EC del documento a +5939XXXXXXXX.
      const cvWhatsapp = normalizeEcuadorPhone(parsed.phone ?? '')
      if (cvWhatsapp) { setPhone(cvWhatsapp); filled += 1 }
      if (parsed.cedula) { setCedula(parsed.cedula); filled += 1 }
      if (parsed.cargo) { setCargo(parsed.cargo); filled += 1 }
      if (parsed.gender) { setGender(parsed.gender); filled += 1 }

      // Sin WhatsApp en el CV: cruzarlo por correo/nombre con Mi Camello.
      if (!cvWhatsapp && (parsed.email || parsed.name)) {
        try {
          const crossed = await lookupWhatsAppByEmailOrName({
            companyId: company.id,
            email: parsed.email ?? '',
            name: parsed.name ?? '',
          })
          if (crossed) {
            setPhone(crossed)
            filled += 1
            setWhatsappNote(`WhatsApp autocompletado desde Mi Camello: ${crossed}`)
          }
        } catch {
          /* offline: createMember reintenta el cruce / lo cola para al volver online */
        }
      } else if (cvWhatsapp) {
        setWhatsappNote(`WhatsApp detectado en el CV: ${cvWhatsapp}`)
      }

      setCvNote(
        filled > 0
          ? `CV detectado: se autocompletaron ${filled} dato(s). Revisa y confirma antes de guardar.`
          : 'No se detectó texto legible en el archivo (foto escaneada): completa la ficha manualmente.',
      )
    } catch (error) {
      setCvNote('No se pudo leer el archivo; completa la ficha manualmente.')
      void error
    }
  }

  // Al cruzar un correo (o el nombre) con Mi Camello, autocompletar el WhatsApp
  // si el campo está vacío o en "0". Un intento por correo/nombre (debounce 500ms).
  useEffect(() => {
    if (!open || issued) return
    if (!isEmptyPhone(phone)) return
    const identity = `${email.trim().toLowerCase()}|${name.trim().toLowerCase()}`
    if (!email.trim() && !name.trim()) return
    if (whatsappLookupKeyRef.current === identity) return
    const timer = window.setTimeout(() => {
      whatsappLookupKeyRef.current = identity
      void lookupWhatsAppByEmailOrName({ companyId: company.id, email, name })
        .then((found) => {
          if (found) {
            setPhone(found)
            setWhatsappNote(`WhatsApp autocompletado desde Mi Camello: ${found}`)
          }
        })
        .catch(() => undefined)
    }, 500)
    return () => window.clearTimeout(timer)
    // Solo disparar ante cambios de identidad/correo, no por el teléfono ya llenado.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, issued, email, name, company.id])

  const submit = async () => {
    if (!name.trim() || !email.trim() || !areaId) {
      toast.error('Datos incompletos', 'Nombre, correo y área son obligatorios.')
      return
    }
    setBusy(true)
    try {
      // Último cruce antes de guardar: campo vacío/"0" → buscar en Mi Camello.
      let phoneToSave = normalizeEcuadorPhone(phone)
      if (!phoneToSave) {
        try {
          phoneToSave = await lookupWhatsAppByEmailOrName({ companyId: company.id, email, name })
        } catch {
          phoneToSave = ''
        }
        if (phoneToSave) setPhone(phoneToSave)
      }
      const member = await createMember(company, {
        name,
        email,
        phone: phoneToSave || phone,
        cedula,
        cargo,
        hourlyRate: hourlyRate ? Number(hourlyRate) : undefined,
        cvFileName: cvFileName || undefined,
        gender,
        areaId,
        notes,
        workerUid: matches.find((request) => request.workerUid)?.workerUid ?? null,
      })
      const code = member.accessCode ?? member.code ?? ''
      if (matches.length > 0) {
        toast.success('¡Solicitud de Mi Camello detectada!', `Se vinculó la solicitud de ${matches[0].workerName ?? matches[0].workerEmail}.`)
      }
      if (code) {
        setIssued({
          code,
          name: member.name,
          email: member.email,
          linked: matches.length,
        })
        toast.success(
          'Código de acceso emitido',
          `Código ${code} generado y vinculado a ${member.email}.`,
        )
        return
      }
      toast.success(
        'Trabajador agregado',
        company.status === 'active'
          ? `Código ${code} generado y vinculado a ${member.email}.`
          : 'Empresa en stand-by: el código queda retenido hasta la verificación.',
      )
      onClose()
    } catch (error) {
      toast.error('No se pudo agregar', error instanceof Error ? error.message : undefined)
    } finally {
      setBusy(false)
    }
  }

  const copyIssuedCode = async () => {
    if (!issued) return
    try {
      await navigator.clipboard.writeText(issued.code)
      setCopied(true)
      toast.success('Código copiado', issued.code)
    } catch {
      toast.error('No se pudo copiar', 'Selecciona el código manualmente.')
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Agregar trabajador"
      description="Al guardar, Oasis cruza el correo con las solicitudes pendientes de Mi Camello y emite un código de un solo uso."
      footer={
        issued ? (
          <Button onClick={onClose}>Listo</Button>
        ) : (
          <>
            <Button variant="ghost" onClick={onClose}>
              Cancelar
            </Button>
            <Button onClick={submit} loading={busy} disabled={areas.length === 0}>
              <UserPlus className="h-4 w-4" />
              Agregar y emitir código
            </Button>
          </>
        )
      }
    >
      <div className="space-y-4">
        {issued ? (
          <div className="space-y-4">
            <div className="rounded-2xl border border-accent-green/40 bg-accent-green/10 p-5 text-center">
              <CheckCircle2 className="mx-auto h-8 w-8 text-accent-green" />
              <p className="mt-2 text-sm font-semibold text-content">Código de acceso emitido</p>
              <p className="mt-1 text-[11px] leading-relaxed text-muted">
                {issued.name} · {issued.email}
              </p>
              <p className="mt-4 font-mono text-4xl font-bold tracking-[0.35em] text-accent-green">
                {issued.code}
              </p>
              <Button variant="secondary" size="sm" className="mt-4" onClick={copyIssuedCode}>
                {copied ? 'Copiado' : 'Copiar código'}
              </Button>
            </div>
            {issued.linked > 0 && (
              <p className="rounded-xl border border-accent-green/30 bg-accent-green/5 px-3.5 py-3 text-[11px] leading-relaxed text-accent-green">
                ¡Solicitud de Mi Camello detectada! Se vinculó {issued.linked} solicitud(es) y la
                clave quedó disponible al instante para el trabajador.
              </p>
            )}
            <p className="text-[11px] leading-relaxed text-muted">
              La solicitud ya quedó en estado <span className="font-semibold text-content">ready</span>{' '}
              con este código en la colección raíz y en la subcolección de la empresa.
            </p>
          </div>
        ) : areas.length === 0 ? (
          <div className="rounded-xl border border-accent-amber/25 bg-accent-amber/5 px-3.5 py-3 text-xs text-muted">
            Primero crea un área para esta empresa.
          </div>
        ) : (
          <>
            <label className="block cursor-pointer rounded-2xl border border-dashed border-accent-green/40 bg-accent-green/5 px-4 py-4 text-center transition hover:border-accent-green/70">
              <Upload className="mx-auto h-5 w-5 text-accent-green" />
              <span className="mt-1 block text-xs font-semibold text-content">Subir CV — foto, PDF o Word (.doc/.docx)</span>
              <span className="mt-0.5 block text-[11px] text-muted">
                {cvFileName ? `Archivo: ${cvFileName}` : 'Autocompleta nombre, cédula, correo, teléfono, cargo y género'}
              </span>
              <input
                type="file"
                accept=".pdf,.doc,.docx,image/*,.txt"
                className="hidden"
                onChange={(event) => void handleCV(event.target.files?.[0])}
              />
            </label>
            {cvNote && (
              <p className="rounded-xl border border-line bg-surface2 px-3.5 py-3 text-[11px] leading-relaxed text-muted">{cvNote}</p>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Nombre completo" htmlFor="member-name">
                <Input
                  id="member-name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="Ej. María Fernanda López"
                  autoFocus
                />
              </Field>
              <Field label="Correo" hint="clave para el cruce" htmlFor="member-email">
                <Input
                  id="member-email"
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="persona@correo.com"
                />
              </Field>
            </div>

            {email.trim() && (
              <div
                className={
                  matches.length > 0
                    ? 'rounded-xl border border-accent-green/30 bg-accent-green/5 px-3.5 py-3 text-xs text-accent-green'
                    : 'rounded-xl border border-line bg-surface2 px-3.5 py-3 text-xs text-muted'
                }
              >
                {matches.length > 0 ? (
                  <span className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>
                      <span className="block font-semibold">¡Solicitud de Mi Camello detectada!</span>
                      {matches[0].workerName ?? matches[0].workerEmail} · se vinculará su cuenta
                      (UID {matches[0].workerUid ?? 'pendiente'}), se creará su membresía y se emitirá
                      un código de 6 caracteres al guardar.
                    </span>
                  </span>
                ) : (
                  <span>
                    Sin solicitud previa. Se creará el pre-registro y el código quedará listo para
                    entrega automática.
                  </span>
                )}
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <Field
                label="WhatsApp"
                hint={whatsappNote || 'opcional · se autocompleta desde el CV o Mi Camello'}
                htmlFor="member-phone"
              >
                <Input
                  id="member-phone"
                  value={phone}
                  onChange={(event) => setPhone(event.target.value)}
                  onBlur={(event) => {
                    const normalized = normalizeEcuadorPhone(event.target.value)
                    if (normalized) setPhone(normalized)
                  }}
                  placeholder="+593 99 000 0000"
                />
              </Field>
              <Field label="Género" htmlFor="member-gender">
                <Select
                  id="member-gender"
                  value={gender}
                  onChange={(event) => setGender(event.target.value as MemberGender)}
                >
                  <option value="femenino">Femenino</option>
                  <option value="masculino">Masculino</option>
                  <option value="neutro">Neutro / no especifica</option>
                </Select>
              </Field>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Cédula" hint="del CV" htmlFor="member-cedula">
                <Input id="member-cedula" value={cedula} onChange={(event) => setCedula(event.target.value)} placeholder="1712345678" />
              </Field>
              <Field label="Cargo" hint="del CV" htmlFor="member-cargo">
                <Input id="member-cargo" value={cargo} onChange={(event) => setCargo(event.target.value)} placeholder="Ej. Bodeguero" />
              </Field>
              <Field label="Valor/hora (USD)" hint="opcional" htmlFor="member-rate">
                <Input id="member-rate" type="number" min={0} step="0.25" value={hourlyRate} onChange={(event) => setHourlyRate(event.target.value)} placeholder="Empresa" />
              </Field>
            </div>

            <Field label="Área" htmlFor="member-area">
              <Select
                id="member-area"
                value={areaId}
                onChange={(event) => setAreaId(event.target.value)}
              >
                {areas.map((area) => (
                  <option key={area.id} value={area.id}>
                    {area.name}
                  </option>
                ))}
              </Select>
            </Field>

            <Field label="Notas" hint="opcional" htmlFor="member-notes">
              <Textarea
                id="member-notes"
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                rows={2}
                placeholder="Turno, referencia o novedad"
              />
            </Field>

            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-surface2 px-3.5 py-3 text-[11px] text-muted">
              <Badge tone="neutral">
                {workerCount}/{company.workerLimit} trabajadores
              </Badge>
              <span>Plan {company.planTier === 'corporate' ? 'corporativo' : company.planTier === 'edu' ? 'institucional' : 'personal'}</span>
              {company.status !== 'active' && (
                <span className="text-accent-amber">· empresa en verificación</span>
              )}
            </div>
          </>
        )}
      </div>
    </Modal>
  )
}

export function DeductionModal({
  open,
  onClose,
  company,
  member,
  createdBy,
}: {
  open: boolean
  onClose: () => void
  company: Company
  member: Member | null
  createdBy: string
}) {
  const toast = useToast()
  const [concept, setConcept] = useState('')
  const [amount, setAmount] = useState('10.00')
  const [mode, setMode] = useState<'direct' | 'installments'>('direct')
  const [maxMonths, setMaxMonths] = useState('3')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (open) {
      setConcept('')
      setAmount('10.00')
      setMode('direct')
      setMaxMonths('3')
    }
  }, [open])

  const submit = async () => {
    if (!member) return
    const value = Number(amount)
    if (!concept.trim() || !Number.isFinite(value) || value <= 0) {
      toast.error('Datos inválidos', 'Describe el insumo y usa un monto mayor a cero.')
      return
    }
    setBusy(true)
    try {
      await createDeduction({
        companyId: company.id,
        memberId: member.id,
        areaId: member.areaId,
        concept,
        amount: value,
        mode,
        maxMonths: mode === 'installments' ? Number(maxMonths) : undefined,
        createdBy,
      })
      toast.success(
        'Descuento registrado',
        mode === 'direct'
          ? 'Se aplicará el 100% en el siguiente cierre.'
          : 'El trabajador podrá elegir pago directo o en cuotas desde Mi Camello.',
      )
      onClose()
    } catch (error) {
      toast.error('No se pudo registrar', error instanceof Error ? error.message : undefined)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Descuento por insumos o materiales"
      description={
        member
          ? `${member.name} · ${company.name}. Elige cobro directo o permite cuotas dentro del plazo autorizado.`
          : undefined
      }
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button onClick={submit} loading={busy}>
            <Receipt className="h-4 w-4" />
            Registrar descuento
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Concepto" htmlFor="ded-concept">
          <Input
            id="ded-concept"
            value={concept}
            onChange={(event) => setConcept(event.target.value)}
            placeholder="Ej. Kit de herramientas, insumos, uniforme…"
            autoFocus
          />
        </Field>
        <Field label="Monto (USD)" htmlFor="ded-amount">
          <Input
            id="ded-amount"
            type="number"
            min="0.01"
            step="0.01"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
          />
        </Field>

        <div className="grid gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => setMode('direct')}
            className={`rounded-2xl border p-4 text-left transition ${
              mode === 'direct'
                ? 'border-accent-green/50 bg-accent-green/5'
                : 'border-line bg-surface2 hover:border-accent-green/30'
            }`}
          >
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold text-content">Descuento directo</p>
              {mode === 'direct' && <CheckCircle2 className="h-4 w-4 text-accent-green" />}
            </div>
            <p className="mt-1 text-xs leading-relaxed text-muted">
              100% del valor en el siguiente cierre de nómina.
            </p>
          </button>
          <button
            type="button"
            onClick={() => setMode('installments')}
            className={`rounded-2xl border p-4 text-left transition ${
              mode === 'installments'
                ? 'border-accent-amber/50 bg-accent-amber/5'
                : 'border-line bg-surface2 hover:border-accent-amber/30'
            }`}
          >
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold text-content">Permitir cuotas</p>
              {mode === 'installments' && <CheckCircle2 className="h-4 w-4 text-accent-amber" />}
            </div>
            <p className="mt-1 text-xs leading-relaxed text-muted">
              El trabajador elige pago directo, semanal o mensual dentro del plazo.
            </p>
          </button>
        </div>

        {mode === 'installments' && (
          <Field
            label="Plazo máximo autorizado"
            hint={`${maxMonths} meses`}
            htmlFor="ded-months"
          >
            <div className="space-y-2">
              <input
                id="ded-months"
                type="range"
                min={1}
                max={12}
                step={1}
                value={maxMonths}
                onChange={(event) => setMaxMonths(event.target.value)}
                className="w-full"
              />
              <div className="flex items-center justify-between text-[10px] text-muted">
                <span>1 mes</span>
                <span>12 meses</span>
              </div>
            </div>
          </Field>
        )}

        {mode === 'installments' && (
          <div className="rounded-xl border border-accent-amber/25 bg-accent-amber/5 px-3.5 py-3 text-xs leading-relaxed text-muted">
            El descuento quedará en estado{' '}
            <span className="font-semibold text-accent-amber">pending_worker_choice</span>. En Mi
            Camello el trabajador verá {formatMoney(Number(amount) || 0)} y podrá elegir cómo pagarlo.
          </div>
        )}
      </div>
    </Modal>
  )
}

export function AbsenceModal({
  open,
  onClose,
  company,
  member,
  settings,
  areaName,
}: {
  open: boolean
  onClose: () => void
  company: Company
  member: Member | null
  settings: CompanySettings | null
  areaName: string
}) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const limit = settings?.absenceLimit ?? 3
  const nextCount = (member?.absenceCount ?? 0) + 1
  const willTerminate = (settings?.autoTermination ?? true) && nextCount > limit

  const submit = async () => {
    if (!member) return
    setBusy(true)
    try {
      const result = await recordAbsence(company, member, areaName, settings)
      if (result.terminated) {
        await recordCertificate({
          companyId: company.id,
          memberId: member.id,
          memberName: member.name,
          areaName,
          reason: 'absence_limit',
          issuedBy: company.ownerUid,
        }).catch(() => null)
        if (!printCertificate(result.member ?? member, company, areaName, { endAt: Date.now() })) downloadCertificate(result.member ?? member, company, areaName, { endAt: Date.now() })
        if (member.phone && result.message) openWhatsApp(member.phone, result.message)
        toast.error(
          'Baja automática ejecutada',
          `Se superó el límite de ${limit} faltas. Certificado Laboral generado y cierre de ciclo enviado por WhatsApp.`,
        )
      } else {
        toast.success('Falta registrada', `${nextCount} de ${limit} inasistencias permitidas.`)
      }
      onClose()
    } catch (error) {
      toast.error('No se pudo registrar', error instanceof Error ? error.message : undefined)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      title="Registrar inasistencia"
      description={member ? `${member.name} · ${areaName}` : undefined}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant={willTerminate ? 'danger' : 'amber'} onClick={submit} loading={busy}>
            <AlertTriangle className="h-4 w-4" />
            {willTerminate ? 'Registrar y dar de baja' : 'Registrar falta'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-xl border border-line bg-surface2 p-3">
            <p className="label">Faltas actuales</p>
            <p className="mt-1 font-display text-2xl font-semibold text-content">
              {member?.absenceCount ?? 0}
            </p>
          </div>
          <div className="rounded-xl border border-line bg-surface2 p-3">
            <p className="label">Límite</p>
            <p className="mt-1 font-display text-2xl font-semibold text-content">{limit}</p>
          </div>
        </div>
        <p className="text-xs leading-relaxed text-muted">
          Se registrará una novedad de inasistencia para hoy y se actualizará el contador del
          trabajador. Los mensajes de WhatsApp se preparan según el número de faltas.
        </p>
        {willTerminate && (
          <div className="rounded-xl border border-accent-red/30 bg-accent-red/5 px-3.5 py-3 text-xs leading-relaxed text-accent-red">
            <span className="font-semibold">Atención:</span> esta falta supera el límite. El sistema
            cambiará el estado a <span className="font-mono">terminated</span>, lo desvinculará
            del área y generará el mensaje de cierre de ciclo según su género registrado.
          </div>
        )}
      </div>
    </Modal>
  )
}

export function TerminateModal({
  open,
  onClose,
  company,
  member,
  areaName,
}: {
  open: boolean
  onClose: () => void
  company: Company
  member: Member | null
  areaName: string
}) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [reason, setReason] = useState<TerminationReason>('manual')

  const preview = useMemo(() => {
    if (!member) return null
    return buildTerminationMessage({
      name: member.name,
      company: company.name,
      area: areaName || 'tu área',
      gender: member.gender,
    })
  }, [member, company.name, areaName])

  useEffect(() => {
    if (open) {
      setConfirm(false)
      setReason('manual')
    }
  }, [open])

  const submit = async () => {
    if (!member) return
    setBusy(true)
    try {
      const result = await terminateMember(company, member, areaName, reason)
      // Certificado Laboral automático + aviso empático por WhatsApp según género.
      await recordCertificate({
        companyId: company.id,
        memberId: member.id,
        memberName: member.name,
        areaName,
        reason,
        issuedBy: company.ownerUid,
      }).catch(() => null)
      if (!printCertificate(result.member ?? member, company, areaName, { endAt: Date.now() })) downloadCertificate(result.member ?? member, company, areaName, { endAt: Date.now() })
      if (member.phone && result.message) {
        openWhatsApp(member.phone, result.message)
      }
      toast.success('Contrato finalizado', 'Estado terminated. Certificado Laboral generado y aviso enviado por WhatsApp.')
      onClose()
    } catch (error) {
      toast.error('No se pudo dar de baja', error instanceof Error ? error.message : undefined)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Despedir / Finalizar contrato"
      description="Se desvincula al trabajador de Mi Camello (estado terminated), se genera automáticamente su Certificado Laboral y se envía el mensaje empático según su género."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="danger" onClick={submit} loading={busy} disabled={!confirm}>
            <UserX className="h-4 w-4" />
            Despedir y generar certificado
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {member && (
          <div className="flex items-center gap-3 rounded-xl border border-line bg-surface2 p-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-surface font-display text-xs font-bold text-content">
              {member.name.slice(0, 2).toUpperCase()}
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-content">{member.name}</p>
              <p className="text-[11px] text-muted">
                {member.email} · {areaName || 'Sin área'} · Género {member.gender}
              </p>
            </div>
            <Badge tone="red" className="ml-auto">
              {member.absenceCount} faltas
            </Badge>
          </div>
        )}

        {preview && (
          <div>
            <p className="label">Vista previa del mensaje</p>
            <p className="mt-1.5 rounded-xl border border-line bg-surface2 px-3.5 py-3 text-xs leading-relaxed text-content">
              {preview.message}
            </p>
            <p className="mt-1.5 text-[10px] text-muted">
              Variante {preview.variantId} · selección dinámica por género {preview.gender}.
            </p>
          </div>
        )}

        <Field label="Motivo de la baja" htmlFor="terminate-reason">
          <Select
            id="terminate-reason"
            value={reason}
            onChange={(event) => setReason(event.target.value as TerminationReason)}
          >
            <option value="manual">Despido / decisión administrativa</option>
            <option value="renuncia">Renuncia voluntaria</option>
            <option value="fin_contrato">Fin de contrato u obra</option>
            <option value="bajo_desempeno">Bajo desempeño</option>
            <option value="absence_limit">Límite de faltas</option>
          </Select>
        </Field>

        <div className="rounded-xl border border-line bg-surface2 px-3.5 py-3">
          <Toggle
            checked={confirm}
            onChange={setConfirm}
            label="Confirmo la baja del trabajador"
            description="Esta acción cambia el estado y desvincula al trabajador del área."
          />
        </div>
      </div>
    </Modal>
  )
}

export function AbsenceSummary({ minutes }: { minutes: number }) {
  return (
    <span className="inline-flex items-center gap-1 text-[11px] text-muted">
      <CalendarClock className="h-3.5 w-3.5" />
      {formatMinutes(minutes)} no trabajados
    </span>
  )
}

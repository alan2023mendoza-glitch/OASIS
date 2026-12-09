import { useEffect, useMemo, useState } from 'react'
import { ChevronDown, MessageCircle, Save, Send } from 'lucide-react'
import { useData } from '../../context/DataContext'
import { useToast } from '../../context/ToastContext'
import { useLanguage } from '../../context/LanguageContext'
import { Button } from '../ui/Button'
import { Badge } from '../ui/Badge'
import { Textarea } from '../ui/Field'
import { saveTemplate } from '../../lib/services'
import { dismissalTemplateKey, effectiveTemplates, renderTemplate, TEMPLATE_VARIABLES } from '../../lib/templates'
import { openWhatsApp } from '../../lib/whatsapp'
import { cn } from '../../lib/utils'
import type { Company, MemberGender } from '../../lib/types'

interface Section {
  id: string
  title: string
  description: string
  templateKey: string
  gender?: MemberGender
}

const SECTIONS: Section[] = [
  {
    id: 'bathroom',
    title: '1 · Aviso de exceso de tiempo en baño/descanso',
    description: 'Se envía cuando el trabajador supera los minutos permitidos en la sub-zona.',
    templateKey: 'bathroom_overstay',
  },
  {
    id: 'perimeter',
    title: '2 · Aviso de salida de perímetro',
    description: 'Alerta operativa cuando detecta salida fuera del radio laboral en horario activo.',
    templateKey: 'perimeter_exit',
  },
  {
    id: 'absence',
    title: '3 · Mensaje de ánimo por 1–2 faltas',
    description: 'Mensaje cálido para la primera y segunda inasistencia.',
    templateKey: 'absence_1',
  },
  {
    id: 'dismissal',
    title: '4 · Notificación suavizada por despido / cierre de ciclo',
    description: 'Por límite de faltas o despido manual, con variante según el género del trabajador.',
    templateKey: 'dismissal_neutro',
  },
]

/**
 * Panel desplegable de "Automatización de WhatsApp" con casillas editables
 * precargadas con modelos reales (nunca vacías), guardado y envío de prueba wa.me.
 */
export function WhatsAppAutomationPanel({ company, defaultOpen = false }: { company: Company; defaultOpen?: boolean }) {
  const { getBundle } = useData()
  const toast = useToast()
  const { t } = useLanguage()
  const bundle = getBundle(company.id)

  const [open, setOpen] = useState(defaultOpen)
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [gender, setGender] = useState<MemberGender>('femenino')

  const templates = useMemo(
    () => effectiveTemplates(bundle.templates, company.id),
    [bundle.templates, company.id],
  )

  useEffect(() => {
    setDrafts((current) => {
      const next = { ...current }
      for (const section of SECTIONS) {
        const name = section.id === 'dismissal' ? dismissalTemplateKey(gender) : section.templateKey
        const template = templates.find((item) => item.key === name)
        const draftKey = section.id === 'dismissal' ? `dismissal_${gender}` : section.templateKey
        if (template && next[draftKey] === undefined) next[draftKey] = template.body
      }
      return next
    })
  }, [templates, gender])

  const setDraft = (key: string, value: string) => setDrafts((current) => ({ ...current, [key]: value }))

  const saveSection = async (section: Section) => {
    const key = section.id === 'dismissal' ? dismissalTemplateKey(gender) : section.templateKey
    const template = templates.find((item) => item.key === key)
    if (!template) return
    const body = (drafts[section.id === 'dismissal' ? `dismissal_${gender}` : section.templateKey] ?? template.body).trim()
    if (!body) {
      toast.error('Mensaje vacío', 'Escribe el texto antes de guardar.')
      return
    }
    setBusyKey(section.id)
    try {
      await saveTemplate({ ...template, body, active: true })
      toast.success('Plantilla guardada', template.title)
    } catch (error) {
      toast.error('No se pudo guardar', error instanceof Error ? error.message : undefined)
    } finally {
      setBusyKey(null)
    }
  }

  const sendTest = (section: Section) => {
    const key = section.id === 'dismissal' ? `dismissal_${gender}` : section.templateKey
    const body = drafts[key] ?? ''
    const message = renderTemplate(body, {
      nombre: 'María Fernanda',
      empresa: company.name,
      area: 'Ventas',
      dias_falta: 2,
      minutos: 15,
    })
    openWhatsApp(company.phone, message || 'Prueba de WhatsApp — Oasis de Mi Camello')
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-surface">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className="flex w-full items-center gap-3 px-4 py-3.5 text-left sm:px-5"
        aria-expanded={open}
      >
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-accent-green/30 bg-accent-green/10 text-accent-green">
          <MessageCircle className="h-4 w-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-content">{t('whatsappAutomation')}</span>
          <span className="block text-[11px] text-muted">
            Casillas editables con modelos listos · guarda y prueba por WhatsApp (wa.me)
          </span>
        </span>
        <Badge tone="green" dot>{bundle.templates.filter((item) => item.active).length} activas</Badge>
        <ChevronDown className={cn('h-4 w-4 shrink-0 text-muted transition-transform', open && 'rotate-180')} />
      </button>

      {open && (
        <div className="space-y-4 border-t border-line bg-canvas p-4 sm:p-5">
          <div className="flex flex-wrap gap-1.5">
            {TEMPLATE_VARIABLES.map((variable) => (
              <code key={variable} className="rounded-md border border-line bg-surface2 px-1.5 py-0.5 text-[10px] font-medium text-accent-green">
                {variable}
              </code>
            ))}
          </div>

          {SECTIONS.map((section) => {
            const draftKey = section.id === 'dismissal' ? `dismissal_${gender}` : section.templateKey
            const value = drafts[draftKey] ?? templates.find((item) => item.key === (section.id === 'dismissal' ? dismissalTemplateKey(gender) : section.templateKey))?.body ?? ''
            const preview = renderTemplate(value, {
              nombre: 'María Fernanda',
              empresa: company.name,
              area: 'Ventas',
              dias_falta: 2,
              minutos: 15,
            })
            return (
              <div key={section.id} className="rounded-2xl border border-line bg-surface p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-content">{section.title}</p>
                    <p className="mt-0.5 text-[11px] text-muted">{section.description}</p>
                  </div>
                  {section.id === 'dismissal' && (
                    <div className="flex items-center gap-1 rounded-xl border border-line bg-surface2 p-1">
                      {(['masculino', 'femenino', 'neutro'] as MemberGender[]).map((option) => (
                        <button
                          key={option}
                          type="button"
                          onClick={() => setGender(option)}
                          className={cn(
                            'rounded-lg px-2.5 py-1 text-[11px] font-semibold transition',
                            gender === option ? 'bg-surface text-content shadow-soft' : 'text-muted',
                          )}
                        >
                          {option === 'masculino' ? 'Estimado' : option === 'femenino' ? 'Estimada' : 'Neutro'}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <Textarea
                  value={value}
                  onChange={(event) => setDraft(draftKey, event.target.value)}
                  rows={3}
                  className="mt-3"
                  aria-label={section.title}
                />
                <p className="mt-2 rounded-xl border border-line bg-surface2 px-3 py-2 text-[11px] leading-relaxed text-muted">
                  <span className="font-semibold text-content">Vista previa: </span>
                  {preview}
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Button size="sm" onClick={() => void saveSection(section)} loading={busyKey === section.id}>
                    <Save className="h-3.5 w-3.5" />
                    Guardar cambios
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => sendTest(section)}>
                    <Send className="h-3.5 w-3.5" />
                    {t('sendTest')}
                  </Button>
                </div>

                {section.id === 'absence' && (
                  <p className="mt-3 text-[10px] leading-relaxed text-muted">
                    La variante de 2 faltas usa la plantilla «Mensaje de ánimo · 2 faltas» y también es editable en
                    Plantillas de WhatsApp.
                  </p>
                )}
              </div>
            )
          })}

          <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface2 px-3.5 py-3">
            <span className="text-[11px] text-muted">
              Al despedir o al superar el límite de faltas se envía la variante por género junto con el Certificado Laboral.
            </span>
</div>
        </div>
      )}
    </div>
  )
}

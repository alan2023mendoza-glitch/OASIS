import { useMemo, useRef, useState } from 'react'
import {
  Edit3,
  MessageSquare,
  Plus,
  Send,
  Sparkles,
  Trash2,
  Variable,
} from 'lucide-react'
import { useCompanyContext } from './CompanyLayout'
import { useData } from '../context/DataContext'
import { useToast } from '../context/ToastContext'
import { useLanguage } from '../context/LanguageContext'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { Field, Input, Textarea } from '../components/ui/Field'
import { Modal } from '../components/ui/Modal'
import { Badge } from '../components/ui/Badge'
import { EmptyState } from '../components/ui/EmptyState'
import { createCustomTemplate, deleteTemplate, saveTemplate } from '../lib/services'
import { effectiveTemplates, TEMPLATE_VARIABLES, renderTemplate } from '../lib/templates'
import { openWhatsApp } from '../lib/whatsapp'
import { formatDateTime } from '../lib/utils'
import type { WhatsAppTemplate } from '../lib/types'

const PREVIEW_VARS = {
  nombre: 'María Fernanda',
  area: 'Ventas',
  dias_falta: 2,
  minutos: 12,
}

export function TemplatesPage() {
  const { company } = useCompanyContext()
  const { getBundle } = useData()
  const toast = useToast()
  const bundle = getBundle(company.id)
  const { t } = useLanguage()

  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<WhatsAppTemplate | null>(null)
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [active, setActive] = useState(true)
  const [busy, setBusy] = useState(false)
  const bodyRef = useRef<HTMLTextAreaElement>(null)

  const templates = effectiveTemplates(bundle.templates, company.id)
  const systemCount = templates.filter((template) => template.system).length
  const customCount = templates.filter((template) => !template.system).length
  const activeCount = templates.filter((template) => template.active).length

  const preview = useMemo(
    () =>
      renderTemplate(body || 'Escribe el mensaje para ver la vista previa…', {
        ...PREVIEW_VARS,
        empresa: company.name,
      }),
    [body, company.name],
  )

  const openCreate = () => {
    setEditing(null)
    setTitle('')
    setBody('Hola {nombre}, te escribimos de {empresa}…')
    setActive(true)
    setModalOpen(true)
  }

  const openEdit = (template: WhatsAppTemplate) => {
    setEditing(template)
    setTitle(template.title)
    setBody(template.body)
    setActive(template.active)
    setModalOpen(true)
  }

  const insertVariable = (variable: string) => {
    const element = bodyRef.current
    if (!element) {
      setBody((current) => `${current}${variable}`)
      return
    }
    const start = element.selectionStart ?? body.length
    const end = element.selectionEnd ?? body.length
    const next = `${body.slice(0, start)}${variable}${body.slice(end)}`
    setBody(next)
    requestAnimationFrame(() => {
      element.focus()
      element.setSelectionRange(start + variable.length, start + variable.length)
    })
  }

  const submit = async () => {
    if (!title.trim() || !body.trim()) {
      toast.error('Faltan datos', 'El título y el mensaje son obligatorios.')
      return
    }
    setBusy(true)
    try {
      if (editing) {
        await saveTemplate({ ...editing, title: title.trim(), body: body.trim(), active })
        toast.success('Plantilla actualizada')
      } else {
        const created = await createCustomTemplate(company.id, title, body)
        if (!active) await saveTemplate({ ...created, active: false })
        toast.success('Plantilla creada', 'Disponible para los envíos de WhatsApp.')
      }
      setModalOpen(false)
    } catch (error) {
      toast.error('No se pudo guardar', error instanceof Error ? error.message : undefined)
    } finally {
      setBusy(false)
    }
  }

  const toggleActive = async (template: WhatsAppTemplate) => {
    try {
      await saveTemplate({ ...template, active: !template.active })
      toast.success(template.active ? 'Plantilla desactivada' : 'Plantilla activada')
    } catch (error) {
      toast.error('No se pudo actualizar', error instanceof Error ? error.message : undefined)
    }
  }

  const remove = async (template: WhatsAppTemplate) => {
    try {
      await deleteTemplate(company.id, template)
      toast.success('Plantilla eliminada')
    } catch (error) {
      toast.error('No se pudo eliminar', error instanceof Error ? error.message : undefined)
    }
  }

  const sendPreview = () => {
    openWhatsApp(
      company.phone,
      renderTemplate(body, { ...PREVIEW_VARS, empresa: company.name }),
    )
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="w-full break-words font-display text-lg font-semibold leading-snug text-content">{t('templates')} de WhatsApp</h2>
          <p className="text-[11px] text-muted">
            Mensajes editables para baño, perímetro e inasistencias.
          </p>
        </div>
        <Button onClick={openCreate}>
          <Plus className="h-4 w-4" />
          Nueva plantilla
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="card p-4">
          <div className="flex items-center justify-between">
            <p className="label">Plantillas</p>
            <MessageSquare className="h-4 w-4 text-accent-green" />
          </div>
          <p className="mt-2 font-display text-xl font-semibold text-content">{templates.length}</p>
        </div>
        <div className="card p-4">
          <div className="flex items-center justify-between">
            <p className="label">Activas</p>
            <Sparkles className="h-4 w-4 text-accent-green" />
          </div>
          <p className="mt-2 font-display text-xl font-semibold text-content">{activeCount}</p>
        </div>
        <div className="card p-4">
          <div className="flex items-center justify-between">
            <p className="label">Del sistema</p>
            <Variable className="h-4 w-4 text-accent-amber" />
          </div>
          <p className="mt-2 font-display text-xl font-semibold text-content">{systemCount}</p>
        </div>
        <div className="card p-4">
          <div className="flex items-center justify-between">
            <p className="label">Personalizadas</p>
            <Edit3 className="h-4 w-4 text-sky-400" />
          </div>
          <p className="mt-2 font-display text-xl font-semibold text-content">{customCount}</p>
        </div>
      </div>

      <div className="rounded-2xl border border-line bg-surface px-4 py-3">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-muted">
          Variables disponibles
        </p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {TEMPLATE_VARIABLES.map((variable) => (
            <code
              key={variable}
              className="rounded-md border border-line bg-surface2 px-1.5 py-0.5 text-[10px] font-medium text-accent-green"
            >
              {variable}
            </code>
          ))}
          <span className="text-[10px] text-muted">
            · se reemplazan automáticamente al enviar
          </span>
        </div>
      </div>

      {templates.length === 0 ? (
        <EmptyState
          icon={<MessageSquare className="h-5 w-5" />}
          title="Sin plantillas"
          description="Crea tu primer mensaje reutilizable con variables dinámicas."
          action={
            <Button size="sm" onClick={openCreate}>
              <Plus className="h-3.5 w-3.5" />
              Nueva plantilla
            </Button>
          }
        />
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {templates.map((template) => (
            <Card key={template.id} className="flex flex-col p-4 sm:p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h3 className="text-sm font-semibold text-content">{template.title}</h3>
                    <Badge tone={template.system ? 'amber' : 'blue'}>
                      {template.system ? 'Sistema' : 'Personalizada'}
                    </Badge>
                    <Badge tone={template.active ? 'green' : 'neutral'}>
                      {template.active ? 'Activa' : 'Inactiva'}
                    </Badge>
                  </div>
                  <p className="mt-0.5 font-mono text-[10px] text-muted">{template.key}</p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={template.active}
                  onClick={() => void toggleActive(template)}
                  className={`relative h-6 w-11 shrink-0 rounded-full border transition ${
                    template.active
                      ? 'border-accent-green/40 bg-accent-green/20'
                      : 'border-line bg-surface2'
                  }`}
                  aria-label={template.active ? 'Desactivar plantilla' : 'Activar plantilla'}
                >
                  <span
                    className={`absolute top-0.5 h-4 w-4 rounded-full transition-all ${
                      template.active
                        ? 'left-[22px] bg-accent-green'
                        : 'left-0.5 bg-muted'
                    }`}
                  />
                </button>
              </div>

              <p className="mt-3 flex-1 whitespace-pre-line rounded-xl border border-line bg-surface2 px-3 py-2.5 text-[11px] leading-relaxed text-muted">
                {renderTemplate(template.body, { ...PREVIEW_VARS, empresa: company.name })}
              </p>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <span className="text-[10px] text-muted">
                  Actualizada {formatDateTime(template.updatedAt ?? template.createdAt)}
                </span>
                <div className="flex items-center gap-1">
                  <Button size="sm" variant="secondary" onClick={() => openEdit(template)}>
                    <Edit3 className="h-3.5 w-3.5" />
                    Editar
                  </Button>
                  {!template.system && (
                    <Button size="icon-sm" variant="ghost" onClick={() => void remove(template)} aria-label="Eliminar">
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Editar plantilla' : 'Nueva plantilla'}
        description="Personaliza el mensaje y usa variables para que cada envío sea contextual."
        size="lg"
        footer={
          <>
            <Button variant="ghost" onClick={() => setModalOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={submit} loading={busy}>
              <MessageSquare className="h-4 w-4" />
              {editing ? 'Guardar cambios' : 'Crear plantilla'}
            </Button>
          </>
        }
      >
        <div className="grid gap-4 lg:grid-cols-[1.15fr_1fr]">
          <div className="space-y-4">
            <Field label="Título" htmlFor="tpl-title">
              <Input
                id="tpl-title"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="Ej. Recordatorio de hidratación"
              />
            </Field>
            <Field label="Mensaje" htmlFor="tpl-body">
              <Textarea
                id="tpl-body"
                ref={bodyRef}
                value={body}
                onChange={(event) => setBody(event.target.value)}
                rows={9}
                placeholder="Hola {nombre}, te escribimos de {empresa}…"
              />
            </Field>
            <div>
              <p className="label mb-1.5">Insertar variable</p>
              <div className="flex flex-wrap gap-1.5">
                {TEMPLATE_VARIABLES.map((variable) => (
                  <button
                    key={variable}
                    type="button"
                    onClick={() => insertVariable(variable)}
                    className="rounded-lg border border-line bg-surface2 px-2 py-1 text-[10px] font-medium text-content transition hover:border-accent-green/40 hover:text-accent-green"
                  >
                    {variable}
                  </button>
                ))}
              </div>
            </div>
            <label className="flex items-center gap-2 rounded-xl border border-line bg-surface2 px-3 py-2.5">
              <input
                type="checkbox"
                checked={active}
                onChange={(event) => setActive(event.target.checked)}
                className="h-4 w-4 rounded border-line bg-surface accent-accent-green"
              />
              <span className="text-[11px] font-medium text-content">
                Plantilla activa para envíos
              </span>
            </label>
          </div>

          <div className="rounded-2xl border border-line bg-surface2 p-3.5">
            <div className="flex items-center justify-between">
              <p className="label">Vista previa</p>
              <Badge tone="green" dot>
                WhatsApp
              </Badge>
            </div>
            <div className="mt-3 rounded-2xl rounded-tl-sm border border-line bg-surface p-3">
              <p className="whitespace-pre-line text-[11px] leading-relaxed text-content">
                {preview}
              </p>
              <p className="mt-2 text-right text-[9px] text-muted">ahora</p>
            </div>
            <div className="mt-2 rounded-xl border border-line bg-surface px-3 py-2 text-[10px] text-muted">
              Variables de ejemplo: <span className="text-content">María Fernanda</span> ·{' '}
              <span className="text-content">{company.name}</span> · <span className="text-content">Ventas</span>{' '}
              · 2 faltas · 12 min
            </div>
            <Button
              size="sm"
              variant="secondary"
              className="mt-3 w-full"
              onClick={sendPreview}
              disabled={!body.trim()}
            >
              <Send className="h-3.5 w-3.5" />
              Probar en WhatsApp
            </Button>
            <p className="mt-2 text-[10px] leading-relaxed text-muted">
              Se abrirá WhatsApp con el mensaje renderizado. No se envía nada automáticamente.
            </p>
          </div>
        </div>
      </Modal>
    </div>
  )
}

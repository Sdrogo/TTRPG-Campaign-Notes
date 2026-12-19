import { useContext, useId, useState, type ReactNode } from 'react';
import { Box, Button, Group, Paper, Stack, Text, Title } from '@mantine/core';
import { CaretDownIcon, CaretUpIcon, CloudCheckIcon, CloudIcon, GearIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { InToolBlockContext } from './stepContext';

interface StepFrameProps {
  /** The step's `h2` ("Domande", "Sondaggi"), left out inside a tool block. */
  title: string;
  /** What sits right of the title: the Master's buttons, the Player's "Accettata". */
  actions?: ReactNode;
  /** The Master's settings as `SettingRow`s; the "Settings" button shows only when there are some. */
  settings?: ReactNode;
  /** The table strip (`TableStrip`), under the settings. */
  strip?: ReactNode;
  children: ReactNode;
}

/**
 * The frame the Questions, DDI and Poll steps share (ticket #476, design 01):
 * the title with the Master's actions on the right, a "Settings" button whose
 * panel is closed whenever the step opens, the table strip, then what the
 * viewer has to do now.
 */
export function StepFrame({ title, actions, settings, strip, children }: StepFrameProps) {
  const { t } = useTranslation();
  const inBlock = useContext(InToolBlockContext);
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const tools = (
    <>
      {settings && (
        <Button
          size="compact-sm"
          variant="default"
          leftSection={<GearIcon size={14} aria-hidden="true" />}
          rightSection={open ? <CaretUpIcon size={12} aria-hidden="true" /> : <CaretDownIcon size={12} aria-hidden="true" />}
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((current) => !current)}
        >
          {t('sessionZero.step.settings')}
        </Button>
      )}
      {actions}
    </>
  );
  const hasTools = Boolean(settings || actions);
  return (
    <div className="sz-step">
      {inBlock ? (
        hasTools && (
          <Group gap="xs" justify="flex-end" className="sz-step-head">
            {tools}
          </Group>
        )
      ) : (
        <Group gap="xs" justify="space-between" align="center" className="sz-step-head">
          <Title order={2} fz="h3">
            {title}
          </Title>
          {hasTools && (
            <Group gap="xs" ml="auto">
              {tools}
            </Group>
          )}
        </Group>
      )}
      {/* Left out while closed, so nothing hidden is in the tab order. */}
      {settings && open && (
        <Paper id={panelId} radius="md" p="sm" className="sz-settings" withBorder>
          {settings}
        </Paper>
      )}
      {strip}
      {children}
    </div>
  );
}

/**
 * One setting of the panel: its name, one dimmed line on what it changes and
 * the control on the right (stacked on a phone). `control` gets the ids that
 * name and describe it.
 */
export function SettingRow({
  label,
  description,
  control,
}: {
  label: string;
  description: string;
  control: (ids: { labelId: string; descriptionId: string }) => ReactNode;
}) {
  const labelId = useId();
  const descriptionId = useId();
  return (
    <div className="sz-setting-row">
      <Box style={{ minWidth: 0 }}>
        <Text id={labelId} size="sm" fw={600}>
          {label}
        </Text>
        <Text id={descriptionId} size="xs" c="dimmed">
          {description}
        </Text>
      </Box>
      <Box className="sz-setting-control">{control({ labelId, descriptionId })}</Box>
    </div>
  );
}

/** Where a form saved as it is typed stands: nothing typed yet, on its way, or stored. */
export type SaveStatus = 'idle' | 'saving' | 'saved';

/** "Salvataggio…" while answers are on their way, "Salvato" once stored; nothing before the first change. */
export function SaveState({ status, savedText }: { status: SaveStatus; savedText?: string }) {
  const { t } = useTranslation();
  if (status === 'idle') return null;
  const saving = status === 'saving';
  return (
    <Group component="span" gap={4} wrap="nowrap" role="status" className="sz-save-state" data-saved={!saving || undefined}>
      {saving ? <CloudIcon size={14} aria-hidden="true" /> : <CloudCheckIcon size={14} aria-hidden="true" />}
      <Text component="span" size="xs">
        {saving ? t('sessionZero.step.saving') : (savedText ?? t('sessionZero.step.saved'))}
      </Text>
    </Group>
  );
}

/**
 * The box at the end of a step with the viewer's last action ("Crea il mio
 * Documento", "Ho letto e accetto") and why; green once done. On a phone it
 * sticks to the bottom of the screen while the step is on it, the title and
 * hint giving way to `status` (design 06, variant A).
 */
export function StepFinish({
  title,
  hint,
  status,
  action,
  done = false,
}: {
  title?: ReactNode;
  hint?: ReactNode;
  status?: ReactNode;
  action?: ReactNode;
  done?: boolean;
}) {
  return (
    <Paper radius="md" p="sm" withBorder className="sz-step-finish" data-done={done || undefined}>
      <Group justify="space-between" wrap="nowrap" gap="sm">
        <Box style={{ minWidth: 0 }}>
          {title && (
            <Text size="sm" fw={600} className="sz-finish-text">
              {title}
            </Text>
          )}
          {hint && (
            <Text size="xs" c="dimmed" className="sz-finish-text">
              {hint}
            </Text>
          )}
          {status && (
            <Group gap="xs" wrap="nowrap" className="sz-finish-status">
              {status}
            </Group>
          )}
        </Box>
        {action && (
          <Box className="sz-finish-action" style={{ flexShrink: 0 }}>
            {action}
          </Box>
        )}
      </Group>
    </Paper>
  );
}

/** A dashed box for a step with nothing in it yet (design 08), with what the viewer can do about it. */
export function EmptyStep({ title, body, children }: { title: string; body?: string; children?: ReactNode }) {
  return (
    <Paper radius="md" p="md" className="sz-step-empty">
      <Stack gap="xs" align="flex-start">
        <Text size="sm" fw={600}>
          {title}
        </Text>
        {body && (
          <Text size="xs" c="dimmed">
            {body}
          </Text>
        )}
        {children}
      </Stack>
    </Paper>
  );
}

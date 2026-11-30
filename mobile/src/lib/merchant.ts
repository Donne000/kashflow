import { colors } from '../theme';

export const REQUEST_STATUS = {
  OPEN: { label: 'En attente', color: colors.warning, bg: colors.warningSoft },
  PAID: { label: 'Payé', color: colors.success, bg: colors.successSoft },
  CANCELLED: { label: 'Annulé', color: colors.muted, bg: colors.border },
} as const;

export const WITHDRAWAL_STATUS = {
  PENDING: { label: 'En cours', color: colors.warning, bg: colors.warningSoft },
  DONE: { label: 'Versé', color: colors.success, bg: colors.successSoft },
  REJECTED: { label: 'Non versé · remboursé', color: colors.error, bg: colors.errorSoft },
} as const;

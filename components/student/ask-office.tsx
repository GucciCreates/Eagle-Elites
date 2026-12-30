import { Glyph } from '@/components/onboarding/photo-ui';
import Icon from '@/components/ui/icons';
import { whatsappLink } from '@/lib/brand';

/** Opens WhatsApp to the office with who and which ride already written. The student adds the question. `row`: a line in a list, not a button. */
export default function AskOffice({ name, ride, row = false }: { name: string; ride?: string | null; row?: boolean }) {
  return (
    <a href={whatsappLink(`Hi Eagles Elite, this is ${name}.${ride ? ` My next ride: ${ride}.` : ''}\n\n`)} target="_blank" rel="noreferrer" className={row ? 'sd-ask' : 'ee-btn ee-btn-secondary w-full'}>
      <Icon name="whatsapp" size={19} className="text-[var(--p-good)]" /> Ask the office
      {row && <Glyph name="chevron" size={16} />}
    </a>
  );
}

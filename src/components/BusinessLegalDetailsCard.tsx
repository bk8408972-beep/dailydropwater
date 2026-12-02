import { Award, Building2, FileBadge2, MapPin, ShieldCheck } from 'lucide-react';

export const BUSINESS_LEGAL_DETAILS = {
  businessName: 'DailyDrop Water',
  location: 'Tolichowki, Hyderabad, Telangana',
  fssaiRegistrationNo: '23626310000189',
  udyamRegistrationNo: 'UDYAM-TS-02-0398231',
} as const;

interface BusinessLegalDetailsCardProps {
  compact?: boolean;
  testId?: string;
}

export function BusinessLegalDetailsCard({
  compact = false,
  testId = 'business-legal-details-card',
}: BusinessLegalDetailsCardProps) {
  const items = [
    {
      label: 'Business Name',
      value: BUSINESS_LEGAL_DETAILS.businessName,
      icon: Building2,
      cardClass: 'bg-white/95 border-blue-200/90',
      iconWrapClass: 'bg-gradient-to-br from-blue-600 to-indigo-600 text-white',
      labelClass: 'text-blue-700',
      valueClass: 'text-slate-900 font-extrabold',
    },
    {
      label: 'Location',
      value: BUSINESS_LEGAL_DETAILS.location,
      icon: MapPin,
      cardClass: 'bg-white/95 border-cyan-200/90',
      iconWrapClass: 'bg-gradient-to-br from-cyan-500 to-teal-600 text-white',
      labelClass: 'text-cyan-800',
      valueClass: 'text-slate-900 font-bold',
    },
    {
      label: 'FSSAI Registration No.',
      value: BUSINESS_LEGAL_DETAILS.fssaiRegistrationNo,
      icon: ShieldCheck,
      cardClass: 'bg-white/95 border-emerald-200/90',
      iconWrapClass: 'bg-gradient-to-br from-emerald-500 to-green-600 text-white',
      labelClass: 'text-emerald-800',
      valueClass: 'text-emerald-950 font-extrabold font-mono tabular-nums tracking-wide',
    },
    {
      label: 'Udyam (MSME) Registration No.',
      value: BUSINESS_LEGAL_DETAILS.udyamRegistrationNo,
      icon: FileBadge2,
      cardClass: 'bg-white/95 border-amber-200/90',
      iconWrapClass: 'bg-gradient-to-br from-amber-500 to-orange-600 text-white',
      labelClass: 'text-amber-800',
      valueClass: 'text-amber-950 font-extrabold font-mono tabular-nums tracking-wide',
    },
  ] as const;

  return (
    <section
      data-testid={testId}
      aria-label="Business & Legal Details"
      className="relative overflow-hidden rounded-2xl border border-blue-200/90 bg-gradient-to-br from-blue-50 via-cyan-50/75 to-emerald-50/85 shadow-sm"
    >
      {/* Colourful 4-tone top accent ribbon */}
      <div aria-hidden="true" className="grid grid-cols-4 h-1.5 w-full">
        <div className="bg-blue-600" />
        <div className="bg-cyan-500" />
        <div className="bg-emerald-500" />
        <div className="bg-amber-500" />
      </div>

      <div className={compact ? 'p-4 sm:p-5 space-y-3.5' : 'p-5 sm:p-6 space-y-4'}>
        <div className="flex items-center gap-3">
          <div
            className={`${
              compact ? 'w-9 h-9 rounded-xl' : 'w-11 h-11 rounded-xl'
            } bg-gradient-to-br from-blue-600 via-cyan-600 to-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs`}
          >
            <Award
              className={compact ? 'w-5 h-5' : 'w-6 h-6'}
              aria-hidden="true"
            />
          </div>
          <div className="min-w-0">
            <h2
              className={`font-display font-extrabold text-slate-900 leading-tight ${
                compact ? 'text-base sm:text-lg' : 'text-lg sm:text-xl'
              }`}
            >
              Business &amp; Legal Details
            </h2>
            <p className="text-xs font-medium text-slate-600 mt-0.5">
              Official Business Registration &amp; Compliance Information
            </p>
          </div>
        </div>

        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
          {items.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.label}
                className={`rounded-xl border ${item.cardClass} ${
                  compact ? 'px-3.5 py-2.5' : 'px-4 py-3'
                } flex items-start gap-3 shadow-2xs`}
              >
                <div
                  className={`${
                    compact ? 'w-8 h-8 rounded-lg' : 'w-9 h-9 rounded-lg'
                  } ${item.iconWrapClass} flex items-center justify-center shrink-0 mt-0.5 shadow-2xs`}
                >
                  <Icon
                    className={compact ? 'w-4 h-4' : 'w-4.5 h-4.5'}
                    aria-hidden="true"
                  />
                </div>
                <div className="min-w-0">
                  <dt
                    className={`text-[11px] font-bold uppercase tracking-wider ${item.labelClass}`}
                  >
                    {item.label}
                  </dt>
                  <dd
                    className={`mt-0.5 break-words ${
                      compact ? 'text-xs sm:text-sm' : 'text-sm sm:text-[15px]'
                    } ${item.valueClass}`}
                  >
                    {item.value}
                  </dd>
                </div>
              </div>
            );
          })}
        </dl>
      </div>
    </section>
  );
}

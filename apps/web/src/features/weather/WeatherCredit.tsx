import { Fragment } from 'react';
import { PageLink } from '../../components/LegalLinks.tsx';

const SOURCES = {
  'open-meteo': [['Open-Meteo', 'https://open-meteo.com/']],
  'met-norway': [
    ['MET Norway', 'https://api.met.no/'],
    ['Meteostat', 'https://meteostat.net/'],
    ['GeoNames', 'https://www.geonames.org/'],
  ],
};

export const WeatherCredit = ({ source = 'open-meteo' }: { source?: keyof typeof SOURCES }) => (
  <p className="text-[13px] text-muted-foreground">
    Weather based on data from{' '}
    {SOURCES[source].map(([name, href]) => (
      <Fragment key={name}>
        <PageLink href={href}>{name}</PageLink>,{' '}
      </Fragment>
    ))}
    <PageLink href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</PageLink>
  </p>
);

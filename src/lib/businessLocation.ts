import type { Advertiser } from './adScheduler';

type BusinessLocation = Pick<Advertiser, 'name' | 'address' | 'locationStatus'>;

// Never present a search result as a verified pin when the address is unknown.
export function businessLocation(ad: BusinessLocation) {
  const documented = ad.locationStatus === 'direccion_documentada';
  const street = ad.locationStatus === 'calle_documentada';
  const query = [ad.name, documented || street ? ad.address : '', 'Utrera, Sevilla, España']
    .filter(Boolean).join(', ');
  return {
    href: 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(query),
    label: documented ? 'Ver ubicación en el mapa' : street ? 'Buscar calle en el mapa' : 'Buscar comercio en el mapa',
    documented,
  };
}

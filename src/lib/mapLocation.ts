import maplibregl, {type ControlPosition, type Map} from 'maplibre-gl';

/** Tracking starts only when the user taps the control. */
export function addMapLocation(map: Map, position: ControlPosition) {
  const notice = document.createElement('div');
  notice.setAttribute('role', 'status');
  notice.style.cssText = 'display:none;position:absolute;top:8px;left:8px;z-index:3;max-width:75%;padding:8px 10px;border-radius:6px;background:#20252b;color:white;font-size:13px;line-height:1.35';
  map.getContainer().appendChild(notice);
  const control = new maplibregl.GeolocateControl({
    positionOptions: {enableHighAccuracy: true, timeout: 15000, maximumAge: 0},
    trackUserLocation: true,
    showUserLocation: true,
    showAccuracyCircle: true,
    fitBoundsOptions: {maxZoom: 15},
  });
  control.on('error', (event) => {
    const error = event as unknown as GeolocationPositionError;
    notice.textContent = error.code === 1
      ? 'Location permission is off. Allow location for DrawOdds in your browser settings.'
      : 'Could not get your location. Check your device location settings and try again.';
    notice.style.display = 'block';
  });
  control.on('geolocate', () => {notice.style.display = 'none';});
  map.addControl(control, position);
  map.once('remove', () => notice.remove());
}


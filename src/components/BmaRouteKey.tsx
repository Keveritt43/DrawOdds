import {bmaRoutes} from '@/lib/roadStyles';

export default function BmaRouteKey(){
 return <div className="small" aria-label="Block Management road key">
  <div style={{display:'flex',gap:'6px 14px',flexWrap:'wrap'}}>
   {bmaRoutes.map(({kind,label,color})=><span key={kind} style={{display:'inline-flex',alignItems:'center',gap:6}}>
    <svg aria-hidden="true" width="34" height="12" viewBox="0 0 34 12">
     <rect width="34" height="12" rx="3" fill="#272f35"/>
     <path d="M3 6H31" stroke={color} strokeWidth="3" strokeDasharray="7 3.5"/>
    </svg>{label}
   </span>)}
  </div>
  <div>Dashed Block Management roads follow property rules. Tap a road and check the FWP map before driving.</div>
 </div>;
}

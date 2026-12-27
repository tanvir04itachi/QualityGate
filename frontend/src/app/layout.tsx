import type { Metadata } from 'next';
import './style.css';
export const metadata:Metadata={title:'QualityGate | Release workspace',description:'Release readiness and quality management'};
export default function Root({children}:{children:React.ReactNode}){return <html lang="en"><body>{children}</body></html>;}


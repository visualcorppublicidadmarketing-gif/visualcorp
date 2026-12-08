export interface VisualCorpTeamMember {
  id: string;
  name: string;
  roleTitle: string;
  area: string;
  usageRole:
    | 'ventas_atencion'
    | 'diseno_grafico'
    | 'diseno_3d_video'
    | 'impresion_rip'
    | 'taller_produccion'
    | 'corte_cnc_laser'
    | 'administracion'
    | 'general';
  isPrinterStation: boolean;
}

export const VISUAL_CORP_TEAM: VisualCorpTeamMember[] = [
  {
    id: 'vicky',
    name: 'Vicky',
    roleTitle: 'Asesor 1 · Coordinadora de Taller',
    area: 'Asesoría Comercial / Taller',
    usageRole: 'ventas_atencion',
    isPrinterStation: false,
  },
  {
    id: 'jonathan',
    name: 'Jonathan',
    roleTitle: 'Diseñador 1',
    area: 'Diseño Gráfico',
    usageRole: 'diseno_grafico',
    isPrinterStation: false,
  },
  {
    id: 'karla',
    name: 'Karla',
    roleTitle: 'Asesor 2',
    area: 'Ventas y Atención al Cliente',
    usageRole: 'ventas_atencion',
    isPrinterStation: false,
  },
  {
    id: 'diana',
    name: 'Diana',
    roleTitle: 'Diseñador 2',
    area: 'Diseño Gráfico',
    usageRole: 'diseno_grafico',
    isPrinterStation: false,
  },
  {
    id: 'arianna',
    name: 'Arianna',
    roleTitle: 'Marketing',
    area: 'Marketing y Contenido',
    usageRole: 'diseno_3d_video',
    isPrinterStation: false,
  },
  {
    id: 'esteban',
    name: 'Esteban',
    roleTitle: 'Diseñador de Marketing y Admin',
    area: 'Marketing · Administración General',
    usageRole: 'diseno_3d_video',
    isPrinterStation: false,
  },
  {
    id: 'billy',
    name: 'Billy',
    roleTitle: 'Área de Impresión (2 PCs / 2 Impresoras)',
    area: 'Impresión Gran Formato',
    usageRole: 'impresion_rip',
    isPrinterStation: true,
  },
  {
    id: 'camila',
    name: 'Camila',
    roleTitle: 'Sublimación e Inventario',
    area: 'Sublimación e Inventario',
    usageRole: 'taller_produccion',
    isPrinterStation: false,
  },
  {
    id: 'jefferson',
    name: 'Jefferson',
    roleTitle: 'Área de Taller',
    area: 'Taller y Acabados',
    usageRole: 'taller_produccion',
    isPrinterStation: false,
  },
  {
    id: 'geovanny',
    name: 'Geovanny',
    roleTitle: 'Área de Taller',
    area: 'Taller y Acabados',
    usageRole: 'taller_produccion',
    isPrinterStation: false,
  },
  {
    id: 'omar',
    name: 'Omar',
    roleTitle: 'Área de Taller',
    area: 'Taller y Acabados',
    usageRole: 'taller_produccion',
    isPrinterStation: false,
  },
  {
    id: 'sandro',
    name: 'Sandro',
    roleTitle: 'Área de Taller',
    area: 'Taller y Acabados',
    usageRole: 'taller_produccion',
    isPrinterStation: false,
  },
];

export const STATION_ROLE_LABELS: Record<string, string> = {
  ventas_atencion: 'Ventas / Atención al Cliente',
  diseno_grafico: 'Diseño Gráfico',
  diseno_3d_video: 'Marketing / 3D / Video',
  impresion_rip: 'Impresión Gran Formato / RIP',
  corte_cnc_laser: 'Corte Láser / CNC / Plotter',
  taller_produccion: 'Taller / Sublimación / Inventario',
  administracion: 'Administración / Contabilidad',
  general: 'Oficina / Uso General',
};

export interface RemoteScriptPreset {
  id: string;
  label: string;
  title: string;
  shell: 'powershell' | 'cmd';
  runAsAdmin: boolean;
  scriptBody: string;
}

export const REMOTE_SCRIPT_PRESETS: RemoteScriptPreset[] = [
  {
    id: 'fix_mouse_usb',
    label: 'Reparar Mouse / USB / HID',
    title: 'Reparar mouse y dispositivos HID / USB',
    shell: 'powershell',
    runAsAdmin: true,
    scriptBody: [
      '$ErrorActionPreference = "Continue"',
      'Write-Output "Reiniciando dispositivos HID / Mouse USB..."',
      '$mice = Get-PnpDevice -Class Mouse,HIDClass -ErrorAction SilentlyContinue | Where-Object { $_.Status -in @("OK","Error","Degraded") }',
      'foreach ($dev in $mice) {',
      '  Write-Output "Procesando: $($dev.FriendlyName) [$($dev.Status)]"',
      '  Disable-PnpDevice -InstanceId $dev.InstanceId -Confirm:$false -ErrorAction SilentlyContinue',
      '  Start-Sleep -Milliseconds 500',
      '  Enable-PnpDevice -InstanceId $dev.InstanceId -Confirm:$false -ErrorAction SilentlyContinue',
      '}',
      'pnputil /scan-devices',
      'Write-Output "Escaneo Plug and Play completado."',
    ].join('\n'),
  },
  {
    id: 'optimize_windows',
    label: 'Optimizar rendimiento Windows',
    title: 'Limpieza de temporales, caché DNS y optimización segura',
    shell: 'powershell',
    runAsAdmin: true,
    scriptBody: [
      '$ErrorActionPreference = "Continue"',
      'Write-Output "Limpiando temporales de usuario y Windows..."',
      'Get-ChildItem "$env:TEMP\\*" -ErrorAction SilentlyContinue | Remove-Item -Recurse -Force -ErrorAction SilentlyContinue',
      'Get-ChildItem "C:\\Windows\\Temp\\*" -ErrorAction SilentlyContinue | Remove-Item -Recurse -Force -ErrorAction SilentlyContinue',
      'ipconfig /flushdns',
      'powercfg /setactive SCHEME_MIN 2>$null',
      'Write-Output "Temporales limpiados, DNS refrescado y plan de alto rendimiento aplicado (si está disponible)."',
    ].join('\n'),
  },
  {
    id: 'fix_network_smb',
    label: 'Reparar Red / DNS / SMB',
    title: 'Reiniciar caché DNS, NetBIOS y descubrimiento de red SMB',
    shell: 'powershell',
    runAsAdmin: true,
    scriptBody: [
      '$ErrorActionPreference = "Continue"',
      'ipconfig /flushdns',
      'ipconfig /registerdns',
      'Restart-Service LanmanWorkstation -Force -ErrorAction SilentlyContinue',
      'Restart-Service fdPHost,FDResPub -ErrorAction SilentlyContinue',
      'Write-Output "Servicios SMB/Red reiniciados:"',
      'Get-SmbConnection | Select-Object ServerName,ShareName,Dialect | Format-Table -AutoSize',
    ].join('\n'),
  },
  {
    id: 'restart_spooler',
    label: 'Reiniciar Cola de Impresión',
    title: 'Limpiar trabajos atascados y reiniciar Print Spooler',
    shell: 'powershell',
    runAsAdmin: true,
    scriptBody: [
      '$ErrorActionPreference = "Continue"',
      'Stop-Service -Name Spooler -Force -ErrorAction SilentlyContinue',
      'Remove-Item "C:\\Windows\\System32\\spool\\PRINTERS\\*" -Force -ErrorAction SilentlyContinue',
      'Start-Service -Name Spooler',
      'Get-Service Spooler | Format-Table Name,Status,StartType -AutoSize',
    ].join('\n'),
  },
  {
    id: 'top_processes',
    label: 'Ver procesos RAM/CPU',
    title: 'Inspeccionar procesos con mayor consumo de CPU y RAM',
    shell: 'powershell',
    runAsAdmin: false,
    scriptBody: [
      'Get-Process | Sort-Object WorkingSet64 -Descending | Select-Object -First 15 ProcessName,Id,@{N="RAM_MB";E={[math]::Round($_.WorkingSet64/1MB,1)}},@{N="CPU_s";E={[math]::Round($_.CPU,1)}} | Format-Table -AutoSize',
    ].join('\n'),
  },
];

export function formatDeviceLabel(device: {
  display_name?: string | null;
  assigned_person?: string | null;
  assigned_area?: string | null;
  station_role?: string | null;
}): string {
  const pc = String(device.display_name || 'PC').trim();
  const person = String(device.assigned_person || '').trim();
  const teamHit = person
    ? VISUAL_CORP_TEAM.find((m) => m.name.toLowerCase() === person.toLowerCase())
    : undefined;
  const roleLabel = teamHit?.roleTitle || (device.station_role ? STATION_ROLE_LABELS[device.station_role] : '') || device.assigned_area || '';
  if (person && roleLabel) return `${person} · ${roleLabel} (${pc})`;
  if (person) return `${person} (${pc})`;
  if (roleLabel) return `${pc} — ${roleLabel}`;
  return pc;
}

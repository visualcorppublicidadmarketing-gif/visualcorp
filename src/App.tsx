import { lazy, Suspense, useEffect, useState } from 'react';
import { BrowserRouter, Link, NavLink, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { GlobalCursor } from './app/GlobalCursor';
import { ArrowDownRight, ArrowUpRight, BadgeCheck, Boxes, BriefcaseBusiness, CalendarDays, ChartNoAxesCombined, Check, ChevronRight, CircleHelp, ClipboardList, Database, FileText, Globe2, History, Image, LayoutDashboard, LogOut, Megaphone, Menu, Package, Palette, Plus, Search, Settings2, ShoppingBag, ShoppingCart, Truck, Users, Wallet, X } from 'lucide-react';
import { WorkspaceProvider, formatDate, localDateKey, useWorkspace } from './app/workspace';
import { AuthProvider, useAuth } from './auth/AuthProvider';
import { ProtectedPage } from './auth/ProtectedPage';
import { supabase } from './lib/supabaseClient';
import { AppFrame, Brand, PageHeading, StatCard } from './app/layout';
import { ThemeProvider } from './app/ThemeProvider';
import { EmptyState, StageBadge } from './components/feedback';
import { DialogProvider } from './components/ui/OperationalKit';
import { CommandPaletteLoader } from './components/ui/CommandPaletteLoader';
import { AppErrorBoundary, OfflineStatusBanner, RouteLoadingFallback } from './components/ui/ResilienceKit';
import './app.css';
import './public-site/deployment.css';
import './design-system.css';

const SuitePresentation = lazy(() => import('./pages/admin/SuitePresentation'));
const UnifiedHome = lazy(() => import('./pages/admin/DashboardPages').then((module) => ({ default: module.UnifiedHome })));
const AdminSuggestionsPage = lazy(() => import('./pages/admin/AdminSuggestionsPage').then((module) => ({ default: module.AdminSuggestionsPage })));
const WebsiteAdmin = lazy(() => import('./pages/admin/WebsiteAdminPage').then((module) => ({ default: module.WebsiteAdmin })));
const SiteArticleManager = lazy(() => import('./pages/admin/SiteArticleManager').then((module) => ({ default: module.SiteArticleManager })));
const BlogAdmin = lazy(() => import('./pages/admin/SiteArticleManager').then((module) => ({ default: module.BlogAdmin })));
const PublicationsAdmin = lazy(() => import('./pages/admin/SiteArticleManager').then((module) => ({ default: module.PublicationsAdmin })));
const PortfolioAdmin = lazy(() => import('./pages/admin/SiteArticleManager').then((module) => ({ default: module.PortfolioAdmin })));
const ServicesAdmin = lazy(() => import('./pages/admin/SiteSectionEditors').then((module) => ({ default: module.ServicesAdminPage })));
const ContactAdmin = lazy(() => import('./pages/admin/SiteSectionEditors').then((module) => ({ default: module.ContactAdminPage })));
const SitePaymentsAdmin = lazy(() => import('./pages/admin/SitePaymentsAdminPage').then((module) => ({ default: module.SitePaymentsAdminPage })));
const StorefrontAdmin = lazy(() => import('./pages/admin/StorefrontAdminPage').then((module) => ({ default: module.StorefrontAdminPage })));
const LeadsPage = lazy(() => import('./pages/admin/CRMPage').then((module) => ({ default: module.LeadsPage })));
const CampaignPage = lazy(() => import('./pages/admin/CampaignPage').then((module) => ({ default: module.CampaignPage })));
const TeamSchedulePage = lazy(() => import('./pages/admin/TeamSchedulePage').then((module) => ({ default: module.TeamSchedulePage })));
const DesignSystemPage = lazy(() => import('./pages/admin/DesignSystemPage').then((module) => ({ default: module.DesignSystemPage })));
const ManualLearningPage = lazy(() => import('./pages/learning/ManualLearningPage').then((module) => ({ default: module.ManualLearningPage })));
const CatalogPage = lazy(() => import('./pages/admin/CatalogPage').then((module) => ({ default: module.CatalogPage })));
const ServiceCatalogPage = lazy(() => import('./pages/admin/ServiceCatalogPage').then((module) => ({ default: module.ServiceCatalogPage })));
const PosPage = lazy(() => import('./pages/pos/CheckoutWorkspace').then((module) => ({ default: module.PosPage })));
const AdvisorFinance = lazy(() => import('./pages/operations/AdvisorFinance').then((module) => ({ default: module.AdvisorFinance })));
const ProductWorkflowRoutesPage = lazy(() => import('./pages/operations/ProductWorkflowRoutesPage').then((module) => ({ default: module.ProductWorkflowRoutesPage })));
const ProductionJobsPage = lazy(() => import('./pages/operations/ProductionJobsPage').then((module) => ({ default: module.ProductionJobsPage })));
const ProductionCoordinationPage = lazy(() => import('./pages/operations/ProductionCoordinationPage').then((module) => ({ default: module.ProductionCoordinationPage })));
const WorkshopBillboardCalendarPage = lazy(() => import('./pages/operations/WorkshopBillboardCalendarPage').then((module) => ({ default: module.WorkshopBillboardCalendarPage })));
const PublicSiteLayout = lazy(() => import('./public-site/PublicSite').then((module) => ({ default: module.PublicSiteLayout })));
const PublicHomePage = lazy(() => import('./public-site/PublicSite').then((module) => ({ default: module.PublicHomePage })));
const ServicesIndexPage = lazy(() => import('./public-site/PublicSite').then((module) => ({ default: module.ServicesIndexPage })));
const SolutionsIndexPage = lazy(() => import('./public-site/PublicSite').then((module) => ({ default: module.SolutionsIndexPage })));
const ServiceDetailPage = lazy(() => import('./public-site/PublicSite').then((module) => ({ default: module.ServiceDetailPage })));
const AboutPage = lazy(() => import('./public-site/PublicSite').then((module) => ({ default: module.AboutPage })));
const ProcessPage = lazy(() => import('./public-site/PublicSite').then((module) => ({ default: module.ProcessPage })));
const ContactPage = lazy(() => import('./public-site/PublicSite').then((module) => ({ default: module.ContactPage })));
const MultiPageQuotePage = lazy(() => import('./public-site/PublicSite').then((module) => ({ default: module.PublicQuotePage })));
const BlogIndexPage = lazy(() => import('./public-site/ShowcasePages').then((module) => ({ default: module.BlogIndexPage })));
const PublicationIndexPage = lazy(() => import('./public-site/ShowcasePages').then((module) => ({ default: module.PublicationIndexPage })));
const PortfolioIndexPage = lazy(() => import('./public-site/ShowcasePages').then((module) => ({ default: module.PortfolioIndexPage })));
const ArticleDetailPage = lazy(() => import('./public-site/ShowcasePages').then((module) => ({ default: module.ArticleDetailPage })));
const PublicationDetailPage = lazy(() => import('./public-site/ShowcasePages').then((module) => ({ default: module.PublicationArticleDetailPage })));
const PortfolioDetailPage = lazy(() => import('./public-site/ShowcasePages').then((module) => ({ default: module.PortfolioArticleDetailPage })));
const PrismaRush = lazy(() => import('./game/PrismaRush'));
const Products = lazy(() => import('./features/products/Products'));
const StorefrontPage = lazy(() => import('./public-site/ShowcasePages').then((module) => ({ default: module.StorefrontPage })));
const StorePromotionsPage = lazy(() => import('./public-site/StorePromotionsPage').then((module) => ({ default: module.StorePromotionsPage })));
const CreativeToolsPage = lazy(() => import('./public-site/tools/CreativeToolsPage').then((module) => ({ default: module.CreativeToolsPage })));
const ProductDesignStudio = lazy(() => import('./public-site/tools/ProductDesignStudio').then((module) => ({ default: module.ProductDesignStudio })));
const PaymentsPage = lazy(() => import('./public-site/PaymentsPage').then((module) => ({ default: module.PaymentsPage })));
const CustomerRegistrationPage = lazy(() => import('./public-site/CustomerRegistrationPage').then((module) => ({ default: module.CustomerRegistrationPage })));
const InventoryWorkspace = lazy(() => import('./components/InventoryWorkspace').then((module) => ({ default: module.InventoryWorkspace })));
const EquipmentInventory = lazy(() => import('./pages/operations/EquipmentInventory').then((module) => ({ default: module.EquipmentInventory })));
const PurchasingWorkspace = lazy(() => import('./components/PurchasingWorkspace').then((module) => ({ default: module.PurchasingWorkspace })));
const PurchaseRequestsPage = lazy(() => import('./pages/operations/PurchaseRequestsPage').then((module) => ({ default: module.PurchaseRequestsPage })));
const CustomerBook = lazy(() => import('./components/CustomerBook').then((module) => ({ default: module.CustomerBook })));
const TeamAccess = lazy(() => import('./components/TeamAccess').then((module) => ({ default: module.TeamAccess })));
const PersonnelPage = lazy(() => import('./components/PersonnelPage').then((module) => ({ default: module.PersonnelPage })));
const BackupWorkspace = lazy(() => import('./components/BackupWorkspace').then((module) => ({ default: module.BackupWorkspace })));
const ChangeLogPanel = lazy(() => import('./components/ChangeLog').then((module) => ({ default: module.ChangeLogPanel })));
const OperationsLifecycle = lazy(() => import('./pages/operations/OperationsLifecycle').then((module) => ({ default: module.OperationsLifecycle })));
const OperationsFinance = lazy(() => import('./pages/operations/OperationsFinance').then((module) => ({ default: module.OperationsFinance })));
const FinanceDailySummary = lazy(() => import('./pages/operations/FinanceDailySummary').then((module) => ({ default: module.FinanceDailySummary })));
const FinanceWeeklySummary = lazy(() => import('./pages/operations/FinanceWeeklySummary').then((module) => ({ default: module.FinanceWeeklySummary })));
const OpenCashMonitor = lazy(() => import('./pages/operations/OpenCashMonitor').then((module) => ({ default: module.OpenCashMonitor })));
const AutomationCenter = lazy(() => import('./components/AutomationCenter').then((module) => ({ default: module.AutomationCenter })));
const VisualCorpVault = lazy(() => import('./components/VisualCorpVault').then((module) => ({ default: module.VisualCorpVault })));
const ClientOrderPortalPage = lazy(() => import('./pages/ClientOrderPortalPage').then((module) => ({ default: module.ClientOrderPortalPage })));
const ShopFloorKiosk = lazy(() => import('./components/ShopFloorKiosk').then((module) => ({ default: module.ShopFloorKiosk })));
const ToolsHub = lazy(() => import('./pages/operations/ToolsHubPage').then((module) => ({ default: module.ToolsHubPage })));
const LabelStudioPage = lazy(() => import('./pages/operations/LabelStudioPage').then((module) => ({ default: module.LabelStudioPage })));
const BackgroundRemoverPage = lazy(() => import('./pages/operations/BackgroundRemoverPage').then((module) => ({ default: module.BackgroundRemoverPage })));
const BoxGeneratorPage = lazy(() => import('./pages/operations/BoxGeneratorPage').then((module) => ({ default: module.BoxGeneratorPage })));
const MonogramGeneratorPage = lazy(() => import('./pages/operations/MonogramGeneratorPage').then((module) => ({ default: module.MonogramGeneratorPage })));
const VectorModelPage = lazy(() => import('./pages/operations/VectorModelPage').then((module) => ({ default: module.VectorModelPage })));
const MeshEditorPage = lazy(() => import('./pages/operations/MeshEditorPage').then((module) => ({ default: module.MeshEditorPage })));
const PrinterRemotePage = lazy(() => import('./pages/operations/PrinterRemotePage').then((module) => ({ default: module.PrinterRemotePage })));
const WorkshopTvPage = lazy(() => import('./pages/operations/WorkshopTvPage').then((module) => ({ default: module.WorkshopTvPage })));
const PrinterRemotePublicPage = lazy(() => import('./public-site/PrinterRemotePublicPage').then((module) => ({ default: module.PrinterRemotePublicPage })));
const AppsDownloadPage = lazy(() => import('./pages/admin/AppsDownloadPage').then((module) => ({ default: module.AppsDownloadPage })));

const wordmark = '/brand/visualcorp-wordmark.png';
const symbol = '/brand/visualcorp-symbol.png';

function mostFrequent(values) { return values.sort((a,b)=>values.filter((item)=>item===b).length-values.filter((item)=>item===a).length)[0]; }

function InventoryPageLegacy() {
  const { data, add, update, remove }=useWorkspace();
  const [form,setForm]=useState({name:'',quantity:'',unit:'unidad',minimum:'0'});
  const [showForm,setShowForm]=useState(false);
  const save=(event)=>{event.preventDefault();if(!form.name.trim())return;add('inventory',{...form,quantity:Number(form.quantity)||0,minimum:Number(form.minimum)||0,unit:form.unit||'unidad'});setForm({name:'',quantity:'',unit:'unidad',minimum:'0'});setShowForm(false);};
  return <AppFrame area="operations"><PageHeading eyebrow="INVENTARIO" title="Materiales y existencias" description="Registra materiales manualmente y define un nivel mínimo de alerta." action={<button className="button button-dark" onClick={()=>setShowForm(!showForm)}><Plus size={16}/> Añadir material</button>}/><div className="stat-grid compact-stats"><StatCard label="Materiales" value={data.inventory.length} icon={Boxes} note="Registros locales" tone="violet"/><StatCard label="Stock bajo" value={data.inventory.filter((item)=>item.quantity<=item.minimum).length} icon={ArrowDownRight} note="En o bajo mínimo" tone="amber"/><StatCard label="Unidades registradas" value={data.inventory.reduce((sum,item)=>sum+Number(item.quantity),0)} icon={Package} note="Suma de cantidades" tone="blue"/></div>{showForm&&<form className="panel campaign-form" onSubmit={save}><div className="panel-heading"><h2>Nuevo material</h2><button type="button" className="icon-button" onClick={()=>setShowForm(false)}><X size={17}/></button></div><div className="field-grid"><label>Nombre<input required value={form.name} onChange={(e)=>setForm({...form,name:e.target.value})} placeholder="Ej. Material"/></label><label>Cantidad inicial<input type="number" min="0" step="any" value={form.quantity} onChange={(e)=>setForm({...form,quantity:e.target.value})}/></label><label>Unidad<input value={form.unit} onChange={(e)=>setForm({...form,unit:e.target.value})} placeholder="unidad, m, pliego…"/></label><label>Nivel mínimo<input type="number" min="0" step="any" value={form.minimum} onChange={(e)=>setForm({...form,minimum:e.target.value})}/></label></div><button className="button button-dark" type="submit">Guardar material <Check size={15}/></button></form>}<section className="panel"><div className="panel-heading"><div><span className="eyebrow">CONTROL DE EXISTENCIAS</span><h2>Inventario</h2></div><span className="muted-count">{data.inventory.length} materiales</span></div>{data.inventory.length===0?<EmptyState icon={Boxes} title="Inventario vacío" text="Añade el primer material; no se importaron existencias de otros sistemas." action={<button className="button button-outline" onClick={()=>setShowForm(true)}>Añadir material <Plus size={15}/></button>}/>:<div className="table-wrap"><table><thead><tr><th>Material</th><th>Existencia</th><th>Mínimo</th><th>Estado</th><th>Acción</th></tr></thead><tbody>{data.inventory.map((item)=><tr key={item.id}><td><b>{item.name}</b><small>Actualizado {formatDate(item.updatedAt||item.createdAt)}</small></td><td><div className="quantity-edit"><button onClick={()=>update('inventory',item.id,{quantity:Math.max(0,Number(item.quantity)-1)})}>−</button><strong>{item.quantity}</strong><span>{item.unit}</span><button onClick={()=>update('inventory',item.id,{quantity:Number(item.quantity)+1})}>+</button></div></td><td>{item.minimum} {item.unit}</td><td><StageBadge stage={Number(item.quantity)<=Number(item.minimum)?'Stock bajo':'Disponible'}/></td><td><button className="icon-button danger" onClick={()=>remove('inventory',item.id)} title="Eliminar material"><X size={16}/></button></td></tr>)}</tbody></table></div>}</section><div className="notice-box"><span><CircleHelp size={17}/></span><div><b>Existencias locales de prueba</b><p>Esta etapa no sincroniza con máquinas, compras, bodegas ni otros dispositivos. No se traspasaron materiales de GigaPrint.</p></div></div></AppFrame>;
}

function InventoryPage() { return <AppFrame area="operations"><InventoryWorkspace/></AppFrame>; }
function EquipmentPage() { return <AppFrame area="operations"><PageHeading eyebrow="INVENTARIO · ACTIVOS" title="Equipos y maquinaria" description="Organiza impresoras, computadoras, prensas, mobiliario y herramientas por área, sucursal, estado y condición."/><EquipmentInventory/></AppFrame>; }
function PurchasingPage() { return <AppFrame area="operations"><PageHeading eyebrow="ABASTECIMIENTO" title="Compras" description="Encuentra proveedores, prepara órdenes y registra cada recepción. El stock se actualiza solo con lo que llegó."/><PurchasingWorkspace/></AppFrame>; }
function AutomationPage() { return <AppFrame area="operations"><AutomationCenter/></AppFrame>; }
function VaultPage() { return <AppFrame area="operations"><VisualCorpVault/></AppFrame>; }
function KioskPage() { return <AppFrame area="operations"><ShopFloorKiosk/></AppFrame>; }

function RouteNotFound() {
  const { pathname } = useLocation();
  const isWorkspaceRoute = ['/panel', '/admin', '/operaciones'].some((basePath) =>
    pathname === basePath || pathname.startsWith(`${basePath}/`));
  const homePath = isWorkspaceRoute ? '/panel' : '/';

  return <main className="access-screen">
    <section className="access-card" aria-labelledby="route-not-found-title">
      <span className="site-eyebrow"><i/> {isWorkspaceRoute ? 'ESPACIO DE TRABAJO' : 'VISUAL CORP'}</span>
      <h1 id="route-not-found-title">No encontramos esta página.</h1>
      <p>La dirección puede haber cambiado o no estar disponible. Regresa al inicio para continuar.</p>
      <Link className="site-primary-button" to={homePath}>
        {isWorkspaceRoute ? 'Volver al panel' : 'Ir al inicio'}
        <ArrowUpRight size={17} aria-hidden="true"/>
      </Link>
      {isWorkspaceRoute && <Link className="button button-outline" to="/">Ir al sitio público</Link>}
    </section>
  </main>;
}

const publicRoutes = [
  { path: '/', element: <PublicHomePage/> },
  { path: '/servicios', element: <ServicesIndexPage/> },
  { path: '/soluciones', element: <SolutionsIndexPage/> },
  { path: '/servicios/:slug', element: <ServiceDetailPage/> },
  { path: '/nosotros', element: <AboutPage/> },
  { path: '/como-trabajamos', element: <ProcessPage/> },
  { path: '/contacto', element: <ContactPage/> },
  { path: '/pagos', element: <PaymentsPage/> },
  { path: '/registro-cliente', element: <CustomerRegistrationPage/> },
  { path: '/cotizador', element: <MultiPageQuotePage/> },
  { path: '/tienda', element: <StorefrontPage/> },
  { path: '/tienda/promociones', element: <StorePromotionsPage/> },
  { path: '/herramientas', element: <CreativeToolsPage/> },
  { path: '/portafolio', element: <PortfolioIndexPage/> },
  { path: '/portafolio/:slug', element: <PortfolioDetailPage/> },
  { path: '/blog', element: <BlogIndexPage/> },
  { path: '/blog/:slug', element: <ArticleDetailPage/> },
  { path: '/publicaciones', element: <PublicationIndexPage/> },
  { path: '/publicaciones/:slug', element: <PublicationDetailPage/> },
  { path: '/seguimiento', element: <ClientOrderPortalPage/> },
  { path: '/seguimiento/:code', element: <ClientOrderPortalPage/> },
];

function AppRouter() {
  const location=useLocation();
  useEffect(() => {
    const canonicalUrl = `${window.location.origin}${location.pathname}`;
    let link = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!link) {
      link = document.createElement('link');
      link.setAttribute('rel', 'canonical');
      document.head.appendChild(link);
    }
    link.setAttribute('href', canonicalUrl);
  }, [location.pathname]);
  if(location.pathname==='/publico') return <Navigate to="/" replace/>;
  return <AppErrorBoundary resetKey={`${location.pathname}${location.search}`}><Suspense fallback={<RouteLoadingFallback />}><Routes>
    <Route path="/juego" element={<PrismaRush/>}/>
    <Route element={<PublicSiteLayout publicRoutes={publicRoutes.map(({ path }) => path)}/>}>
      <Route path="/productos/:slug?" element={<Products/>}/>
      {publicRoutes.map(({ path, element }) => <Route key={path} path={path} element={element}/>)}
    </Route>
    <Route path="/control-impresora" element={<PrinterRemotePublicPage/>}/>
    <Route path="/control-impresora/:code" element={<PrinterRemotePublicPage/>}/>
    <Route path="/admin/presentacion" element={<ProtectedPage area="operations"><SuitePresentation/></ProtectedPage>}/>
    <Route path="/admin/sugerencias" element={<ProtectedPage area="team"><AdminSuggestionsPage/></ProtectedPage>}/>
    <Route path="/admin/aplicaciones" element={<ProtectedPage area="operations"><AppsDownloadPage/></ProtectedPage>}/>
    <Route path="/operaciones/aplicaciones" element={<Navigate to="/admin/aplicaciones" replace/>}/>
    <Route path="/panel" element={<ProtectedPage area="operations"><UnifiedHome/></ProtectedPage>}/><Route path="/admin" element={<Navigate to="/panel" replace/>}/><Route path="/operaciones" element={<Navigate to="/panel" replace/>}/><Route path="/admin/sitio" element={<ProtectedPage area="website"><WebsiteAdmin/></ProtectedPage>}/><Route path="/admin/servicios" element={<ProtectedPage area="website"><ServicesAdmin/></ProtectedPage>}/><Route path="/admin/tienda" element={<ProtectedPage area="website"><StorefrontAdmin/></ProtectedPage>}/><Route path="/admin/contacto" element={<ProtectedPage area="website"><ContactAdmin/></ProtectedPage>}/><Route path="/admin/pagos" element={<ProtectedPage area="website"><SitePaymentsAdmin/></ProtectedPage>}/><Route path="/admin/contenido" element={<ProtectedPage area="website"><SiteArticleManager/></ProtectedPage>}/><Route path="/admin/blog" element={<ProtectedPage area="website"><BlogAdmin/></ProtectedPage>}/><Route path="/admin/publicaciones" element={<ProtectedPage area="website"><PublicationsAdmin/></ProtectedPage>}/><Route path="/admin/portafolio" element={<ProtectedPage area="website"><PortfolioAdmin/></ProtectedPage>}/><Route path="/admin/cambios" element={<Navigate to="/operaciones/cambios" replace/>}/><Route path="/admin/solicitudes" element={<Navigate to="/operaciones/crm" replace/>}/><Route path="/operaciones/catalogo" element={<ProtectedPage area="catalog"><CatalogPage/></ProtectedPage>}/><Route path="/operaciones/servicios" element={<ProtectedPage area="catalog"><ServiceCatalogPage/></ProtectedPage>}/><Route path="/admin/catalogo" element={<Navigate to="/operaciones/catalogo" replace/>}/><Route path="/admin/marketing" element={<Navigate to="/operaciones/marketing" replace/>}/><Route path="/admin/marketing/calendario" element={<Navigate to="/operaciones/marketing/calendario" replace/>}/><Route path="/admin/marketing/campanas" element={<Navigate to="/operaciones/marketing/campanas" replace/>}/><Route path="/admin/respaldo" element={<ProtectedPage area="backup"><AppFrame area="admin"><PageHeading eyebrow="DATOS" title="Respaldo y migración" description="Consulta el respaldo y la procedencia de datos."/><BackupWorkspace/></AppFrame></ProtectedPage>}/>
    <Route
      path="/operaciones/marketing/editor"
      element={
        <ProtectedPage area="operations">
          <AppFrame area="operations">
            <PageHeading eyebrow="MARKETING · DISEÑO" title="Estudio de diseño de productos" description="Crea composiciones para prendas, promocionales y exhibidores en el editor compartido." />
            <div className="vc-tools-workspace vc-admin-creative-workspace">
              <ProductDesignStudio quotePath="/operaciones/cotizador" />
            </div>
          </AppFrame>
        </ProtectedPage>
      }
    />
    <Route path="/admin/editor" element={<Navigate to="/operaciones/marketing/editor" replace/>}/>
    <Route path="/admin/marketing/editor" element={<Navigate to="/operaciones/marketing/editor" replace/>}/>
    <Route path="/admin/manual-aprendizaje/*" element={<ProtectedPage area="website"><ManualLearningPage area="admin"/></ProtectedPage>}/>
    <Route path="/operaciones/manual-aprendizaje/*" element={<ProtectedPage area="operations"><ManualLearningPage area="operations"/></ProtectedPage>}/>
    <Route path="/operaciones/herramientas" element={<ProtectedPage area="operations"><ToolsHub/></ProtectedPage>}/>
    <Route path="/operaciones/herramientas/etiquetas" element={<ProtectedPage area="operations"><LabelStudioPage/></ProtectedPage>}/>
    <Route path="/operaciones/herramientas/quitar-fondo" element={<ProtectedPage area="operations"><BackgroundRemoverPage/></ProtectedPage>}/>
    <Route path="/operaciones/herramientas/generador-cajas" element={<ProtectedPage area="operations"><BoxGeneratorPage/></ProtectedPage>}/>
    <Route path="/operaciones/herramientas/monogramas" element={<ProtectedPage area="operations"><MonogramGeneratorPage/></ProtectedPage>}/>
    <Route path="/operaciones/herramientas/vector-modelo" element={<ProtectedPage area="operations"><VectorModelPage/></ProtectedPage>}/>
    <Route path="/operaciones/herramientas/solidos-3d" element={<ProtectedPage area="operations"><MeshEditorPage/></ProtectedPage>}/>
    <Route path="/operaciones/herramientas/solidos-3d/parametrico" element={<Navigate to="/operaciones/herramientas/solidos-3d" replace/>}/>
    <Route path="/operaciones/herramientas/control-impresora" element={<ProtectedPage area="operations"><PrinterRemotePage/></ProtectedPage>}/>
    <Route path="/operaciones/taller-tv" element={<ProtectedPage area="operations"><WorkshopTvPage/></ProtectedPage>}/>
    <Route path="/operaciones/equipo/horarios" element={<ProtectedPage area="team_schedule"><AppFrame area="operations"><TeamSchedulePage/></AppFrame></ProtectedPage>}/>
    <Route path="/operaciones/equipo/biblioteca-ui" element={<ProtectedPage area="team"><AppFrame area="operations"><DesignSystemPage/></AppFrame></ProtectedPage>}/>
    <Route path="/operaciones/cambios" element={<ProtectedPage area="team"><AppFrame area="operations"><PageHeading eyebrow="EQUIPO" title="Novedades" description="Consulta los cambios compartidos por todo el equipo."/><ChangeLogPanel area="operations"/></AppFrame></ProtectedPage>}/> <Route path="/operaciones/pos" element={<ProtectedPage area="operations"><PosPage/></ProtectedPage>}/><Route path="/operaciones/mi-semana" element={<ProtectedPage area="operations"><AdvisorFinance/></ProtectedPage>}/><Route path="/operaciones/rutas-productos" element={<ProtectedPage area="operations"><ProductWorkflowRoutesPage/></ProtectedPage>}/><Route path="/operaciones/automatizaciones" element={<ProtectedPage area="operations"><AutomationPage/></ProtectedPage>}/><Route path="/operaciones/archivos" element={<ProtectedPage area="operations"><VaultPage/></ProtectedPage>}/><Route path="/operaciones/vault" element={<Navigate to="/operaciones/archivos" replace/>}/><Route path="/operaciones/kiosk" element={<ProtectedPage area="operations"><KioskPage/></ProtectedPage>}/><Route path="/operaciones/taller-kiosk" element={<Navigate to="/operaciones/kiosk" replace/>}/><Route path="/operaciones/coordinacion-trabajos" element={<ProtectedPage area="operations"><ProductionCoordinationPage/></ProtectedPage>}/><Route path="/operaciones/cartelera-taller" element={<ProtectedPage area="operations"><WorkshopBillboardCalendarPage/></ProtectedPage>}/><Route path="/operaciones/cartelera" element={<Navigate to="/operaciones/cartelera-taller" replace/>}/><Route path="/operaciones/calendario-taller" element={<Navigate to="/operaciones/cartelera-taller?tab=calendar" replace/>}/><Route path="/operaciones/trabajos" element={<ProtectedPage area="operations"><ProductionCoordinationPage/></ProtectedPage>}/><Route path="/operaciones/trabajos/:area" element={<ProtectedPage area="operations"><ProductionJobsPage/></ProtectedPage>}/><Route path="/operaciones/finanzas" element={<ProtectedPage area="operations"><AppFrame area="operations"><PageHeading eyebrow="OPERACIONES · VENTAS" title="Finanzas" description="Consulta ventas confirmadas, pagos registrados y saldos por fecha, sucursal y asesora responsable."/><OperationsFinance/></AppFrame></ProtectedPage>}/><Route path="/operaciones/finanzas/resumen-diario" element={<ProtectedPage area="operations"><AppFrame area="operations"><FinanceDailySummary/></AppFrame></ProtectedPage>}/><Route path="/operaciones/finanzas/resumen-semanal" element={<ProtectedPage area="operations"><AppFrame area="operations"><PageHeading eyebrow="OPERACIONES · VENTAS" title="Resumen semanal" description="Revisa ventas y cobros por asesora, medio de pago y día."/><FinanceWeeklySummary/></AppFrame></ProtectedPage>}/><Route path="/operaciones/cajas-abiertas" element={<ProtectedPage area="operations"><OpenCashMonitor/></ProtectedPage>}/><Route path="/operaciones/flujos" element={<ProtectedPage area="operations"><AppFrame area="operations"><PageHeading eyebrow="OPERACIONES" title="Flujos conectados" description="Revisa caja, devoluciones, compras, traslados, producción y cotizaciones desde sus registros compartidos."/><OperationsLifecycle/></AppFrame></ProtectedPage>}/><Route path="/operaciones/cotizador" element={<ProtectedPage area="operations"><PosPage initialCommercialMode="quote"/></ProtectedPage>}/><Route path="/operaciones/calculadora-expres" element={<ProtectedPage area="operations"><Navigate to="/operaciones/pos" replace/></ProtectedPage>}/><Route path="/operaciones/inventario" element={<ProtectedPage area="operations"><InventoryPage/></ProtectedPage>}/><Route path="/operaciones/equipos" element={<ProtectedPage area="operations"><EquipmentPage/></ProtectedPage>}/><Route path="/operaciones/compras" element={<ProtectedPage area="operations"><PurchasingPage/></ProtectedPage>}/><Route path="/operaciones/solicitudes-compras" element={<ProtectedPage area="operations"><PurchaseRequestsPage/></ProtectedPage>}/><Route path="/operaciones/clientes" element={<ProtectedPage area="operations"><AppFrame area="operations"><CustomerBook/></AppFrame></ProtectedPage>}/><Route path="/operaciones/crm" element={<ProtectedPage area="operations"><LeadsPage area="operations"/></ProtectedPage>}/><Route path="/operaciones/marketing" element={<ProtectedPage area="operations"><CampaignPage area="operations" initialSection="overview"/></ProtectedPage>}/><Route path="/operaciones/marketing/calendario" element={<ProtectedPage area="operations"><CampaignPage area="operations" initialSection="calendar"/></ProtectedPage>}/><Route path="/operaciones/marketing/campanas" element={<ProtectedPage area="operations"><CampaignPage area="operations" initialSection="campaigns"/></ProtectedPage>}/><Route path="/operaciones/personal" element={<ProtectedPage area="operations"><AppFrame area="operations"><PersonnelPage/></AppFrame></ProtectedPage>}/><Route path="/operaciones/equipo" element={<Navigate to="/operaciones/equipo/usuarios" replace/>}/><Route path="/operaciones/equipo/:section" element={<ProtectedPage area="team"><AppFrame area="operations"><TeamAccess/></AppFrame></ProtectedPage>}/><Route path="/operaciones/equipo/*" element={<ProtectedPage area="team"><AppFrame area="operations"><TeamAccess/></AppFrame></ProtectedPage>}/>
    <Route path="*" element={<RouteNotFound/>}/>
  </Routes></Suspense></AppErrorBoundary>;
}

export default function App() {
  return <BrowserRouter><ThemeProvider><AuthProvider><WorkspaceProvider><DialogProvider><GlobalCursor/><OfflineStatusBanner/><CommandPaletteLoader/><AppRouter/></DialogProvider></WorkspaceProvider></AuthProvider></ThemeProvider></BrowserRouter>;
}

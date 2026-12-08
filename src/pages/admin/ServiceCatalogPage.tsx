import { useAuth } from '../../auth/AuthProvider';
import { AppFrame, PageHeading } from '../../app/layout';
import { CATALOG_SUB_TABS, ModuleSubTabs } from '../../components/ui/ModuleSubTabs';
import { ServiceCatalog } from './ServiceCatalog';

export function ServiceCatalogPage() {
  const { hasPermission } = useAuth();
  const canEdit = hasPermission('catalog_admin', 'edit', null);
  const canEditPrices = hasPermission('catalog_admin', 'edit_prices', null);
  const canDelete = hasPermission('catalog_admin', 'delete_records', null);

  return <AppFrame area="operations">
    <div className="catalog-page service-catalog-page">
      <PageHeading
        eyebrow="CATÁLOGO COMERCIAL · SERVICIOS"
        title="Servicios para cotizar y vender"
        description="Consulta paquetes, tarifas y condiciones. Los servicios publicados aparecen en el cotizador y el POS."
      />
      <ModuleSubTabs tabs={CATALOG_SUB_TABS} ariaLabel="Secciones de catálogo" />
      <ServiceCatalog canEdit={canEdit} canEditPrices={canEditPrices} canDelete={canDelete}/>
    </div>
  </AppFrame>;
}

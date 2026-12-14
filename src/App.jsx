/* ==========================================================================
   Strata WebGIS: komponen akar
   Bagian: 1 Impor | 2 State | 3 Data turunan | 4 Aksi | 5 Layar status | 6 Tampilan
   Konfigurasi (judul, sumber data, peta dasar, menu) ada di src/config/appConfig.js
   ========================================================================== */

/* ---------- 1. IMPOR ---------- */
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { DEFAULT_LAYERS, DOCUMENT_TITLE } from "./config/appConfig.js";
import useCoreData from "./hooks/useCoreData.js";
import useSpatialLayers from "./hooks/useSpatialLayers.js";
import useStyledSpatial from "./hooks/useStyledSpatial.js";
import useLayerFilters from "./hooks/useLayerFilters.js";
import useUrlState, {
  currentShareUrl,
  readInitialUrlState,
} from "./hooks/useUrlState.js";
import {
  StrataProvider,
  mapCommand,
  useStrataState,
} from "./state/StrataContext.jsx";
import { toast } from "./lib/toast.js";
import { isTypingTarget } from "./lib/keys.js";
import TopBar from "./components/TopBar.jsx";
import Sidebar from "./components/Sidebar.jsx";
import MapView from "./components/MapView.jsx";
import WellPanel from "./components/WellPanel.jsx";
import FeatureInspector from "./components/FeatureInspector.jsx";
import AttributeTable from "./components/AttributeTable.jsx";
import StoryMode from "./components/StoryMode.jsx";
import PresentationOverlay from "./components/PresentationOverlay.jsx";
import { PickBanner } from "./components/MapOverlays.jsx";
import ErrorBoundary from "./components/ErrorBoundary.jsx";
import Toaster from "./components/Toaster.jsx";
import WelcomeCard from "./components/WelcomeCard.jsx";

// Dialog berat dimuat saat pertama dibuka, bukan saat halaman dibuka (three.js dan dasbor tidak ikut paket awal)
const CrossSectionView = lazy(
  () => import("./components/CrossSectionView.jsx"),
);
const Viewer3D = lazy(() => import("./components/Viewer3D.jsx"));
const AnalyticsModal = lazy(() => import("./components/AnalyticsModal.jsx"));
const AnalysisModal = lazy(() => import("./components/AnalysisModal.jsx"));
const EducationModal = lazy(() => import("./components/EducationModal.jsx"));
const DataExplorer = lazy(() => import("./components/DataExplorer.jsx"));
const Quicklook = lazy(() => import("./components/Quicklook.jsx"));
const AboutData = lazy(() => import("./components/AboutData.jsx"));
const ShortcutHelp = lazy(() => import("./components/ShortcutHelp.jsx"));

function DialogLoading() {
  return (
    <div className="modal-overlay" role="status" aria-label="Memuat">
      <div className="spinner" />
    </div>
  );
}

function StatusScreen({ children }) {
  return (
    <div className="app">
      <div className="screen">
        <div className="screen-card">{children}</div>
      </div>
    </div>
  );
}

export default function App() {
  /* ---------- 2. STATE ---------- */
  const { wells, blocks, sites, loading, error, reload } = useCoreData();
  const spatial = useLayerFilters(useStyledSpatial(useSpatialLayers()));
  const initial = readInitialUrlState();

  const [layers, setLayers] = useState(DEFAULT_LAYERS); // layer inti yang menyala
  const [selectedId, setSelectedId] = useState(null); // sumur terpilih
  const [wellScope, setWellScope] = useState(null); // sumur pada site yang dibuka
  const [nav, setNav] = useState(null); // permintaan lompat dari pencarian { type, id, nonce }
  const [dialog, setDialog] = useState(null); // kunci dialog layar penuh
  const [crossSection, setCrossSection] = useState(null); // { wellAId, wellBId }
  const [viewerScope, setViewerScope] = useState(null); // cakupan penampil 3D
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  const ctx = useStrataState({ spatial, initial, onOpenDialog: setDialog });
  // Setiap kali cerita DIBUKA, pembatas kesalahannya mulai bersih (galat lama tidak menempel).
  // Saat ditutup kuncinya tetap, sehingga StoryMode sempat mengembalikan tampilan layer.
  const storyRun = useRef(0);
  const storyWas = useRef(false);
  if (ctx.story && !storyWas.current) storyRun.current += 1;
  storyWas.current = ctx.story;
  useUrlState({ spatial, ctx, core: layers, setCore: setLayers });

  useEffect(() => {
    document.title = DOCUMENT_TITLE;
  }, []);

  /* ---------- 3. DATA TURUNAN ---------- */
  const selectedWell = useMemo(
    () => wells.find((w) => w.id === selectedId) ?? null,
    [wells, selectedId],
  );

  // Kelompok sumur per blok kerja untuk 3D overview
  const overviewGroups = useMemo(
    () =>
      blocks
        .map((block) => {
          const wellIds = new Set(
            sites
              .filter(
                (site) => site.properties.block_id === block.properties.id,
              )
              .flatMap((site) => site.properties.well_ids),
          );
          return {
            id: block.properties.id,
            name: block.properties.name,
            wells: wells.filter((w) => wellIds.has(w.id)),
          };
        })
        .filter((group) => group.wells.length > 0),
    [blocks, sites, wells],
  );

  /* ---------- 4. AKSI ---------- */
  const toggleLayer = useCallback(
    (key) => setLayers((prev) => ({ ...prev, [key]: !prev[key] })),
    [],
  );
  const closeDialog = useCallback(() => setDialog(null), []);

  // Panel kanan: sumur dan objek layer saling bergantian
  useEffect(() => {
    if (selectedId) ctx.setInspecting(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);
  useEffect(() => {
    if (ctx.inspecting) setSelectedId(null);
  }, [ctx.inspecting]);

  const openTable = useCallback(() => {
    const pick =
      ctx.selection?.layerId ??
      spatial.layers.find(
        (l) =>
          spatial.visible[l.id] && spatial.states[l.id]?.status === "ready",
      )?.id ??
      spatial.layers.find((l) => spatial.states[l.id]?.status === "ready")?.id;
    if (pick) ctx.openTable(pick);
    else
      toast(
        "Nyalakan sebuah layer data terlebih dahulu, lalu buka tabel.",
        "info",
      );
  }, [ctx, spatial]);

  const share = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(currentShareUrl());
      toast("Tautan tampilan ini disalin", "success");
    } catch {
      toast(
        "Peramban memblokir papan klip. Salin alamat dari bilah URL.",
        "error",
      );
    }
  }, []);

  const handleAction = useCallback(
    (key) => {
      switch (key) {
        case "map":
          setDialog(null);
          ctx.setPresenting(false);
          break;
        case "story":
          setDialog(null);
          ctx.setStory((s) => !s);
          break;
        case "present":
          setDialog(null);
          ctx.setPresenting(true);
          break;
        case "share":
          share();
          break;
        case "table":
          setDialog(null);
          openTable();
          break;
        case "analyze":
          setDialog(null);
          ctx.setSideTab("analyze");
          setMobileSidebarOpen(true);
          break;
        case "home":
          mapCommand({ type: "home" });
          break;
        default:
          setDialog(key);
      }
    },
    [ctx, share, openTable],
  );

  // Pintasan global satu huruf (dilewati saat mengetik atau ada dialog)
  useEffect(() => {
    const onKey = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isTypingTarget(e.target))
        return;
      const modal = document.querySelector('[aria-modal="true"]');
      if (e.key === "Escape") {
        // Esc ditangani SATU pemilik saja, dari yang paling "di atas": dialog, popup, alat ukur/pilih,
        // cerita, presentasi (masing-masing punya handler sendiri), baru panel detail, lalu level peta.
        const busy =
          modal ||
          document.querySelector(
            ".leaflet-popup, .is-measuring, .is-picking",
          ) ||
          ctx.story ||
          ctx.presenting;
        if (!busy && ctx.inspecting) {
          e.preventDefault(); // MapView tidak ikut mundur level
          ctx.clearSelection();
        }
        return;
      }
      if (modal) return;
      if (e.key === "?") setDialog("help");
      else if (e.key === "q" || e.key === "Q") setDialog("quicklook");
      else if (e.key === "p" || e.key === "P") ctx.setPresenting((v) => !v);
      else if (e.key === "t" || e.key === "T")
        ctx.tableLayer ? ctx.closeTable() : openTable();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [ctx, openTable]);

  const openAllWells3d = () =>
    setViewerScope({
      name: "Pulau Rote, semua sumur",
      wells,
      groups: overviewGroups,
      focusId: null,
    });
  const openSite3d = () => {
    if (!wellScope) return;
    setViewerScope({
      name: wellScope.name,
      wells: wellScope.wells,
      groups: [
        { id: wellScope.id, name: wellScope.name, wells: wellScope.wells },
      ],
      focusId: selectedId,
    });
  };

  // Dialog layar penuh. Tambah dialog baru: entri di TOOLBAR_ACTIONS (config) + entri di sini.
  const dialogs = {
    quicklook: {
      name: "Ringkasan cepat",
      node: (
        <Quicklook
          spatial={spatial}
          wells={wells}
          blocks={blocks}
          sites={sites}
          onClose={closeDialog}
          onOpenDialog={setDialog}
        />
      ),
    },
    about: {
      name: "Tentang data",
      node: <AboutData spatial={spatial} onClose={closeDialog} />,
    },
    help: { name: "Pintasan", node: <ShortcutHelp onClose={closeDialog} /> },
    analytics: {
      name: "Analitik sumur",
      node: (
        <AnalyticsModal wells={wells} onPick={setNav} onClose={closeDialog} />
      ),
    },
    analysis: {
      name: "Analisis pendidikan",
      node: <AnalysisModal spatial={spatial} onClose={closeDialog} />,
    },
    education: {
      name: "Dasbor pendidikan",
      node: <EducationModal spatial={spatial} onClose={closeDialog} />,
    },
    explorer: {
      name: "Penjelajah data",
      node: (
        <DataExplorer
          wells={wells}
          blocks={blocks}
          sites={sites}
          spatial={spatial}
          onOpenEducation={() => setDialog("education")}
          onClose={closeDialog}
        />
      ),
    },
  };
  const activeDialog = dialogs[dialog];
  const busy = spatial.layers.some(
    (l) =>
      (spatial.visible[l.id] || spatial.states[l.id]) &&
      spatial.states[l.id]?.status === "loading",
  );

  /* ---------- 5. LAYAR STATUS ---------- */
  if (error) {
    return (
      <StatusScreen>
        <h2>Gagal memuat data</h2>
        <p className="screen-error">{error}</p>
        <p>
          Pastikan <code>public/data/wells.geojson</code>,{" "}
          <code>block.geojson</code>, dan <code>sites.geojson</code> ada di
          proyek dan berisi JSON yang valid.
        </p>
        <button className="btn-primary" onClick={reload}>
          Coba lagi
        </button>
      </StatusScreen>
    );
  }

  if (loading) {
    return (
      <StatusScreen>
        <div className="spinner" role="status" aria-label="Memuat data" />
        <p>Memuat data sumur dan wilayah…</p>
      </StatusScreen>
    );
  }

  /* ---------- 6. TAMPILAN ---------- */
  return (
    <StrataProvider value={ctx}>
      <div
        className={`app${ctx.presenting ? " presenting" : ""}${ctx.story ? " storying" : ""}`}
      >
        <TopBar
          wells={wells}
          blocks={blocks}
          sites={sites}
          spatial={spatial}
          onPick={setNav}
          onAction={handleAction}
          current={dialog}
          busy={busy}
          mobileOpen={mobileSidebarOpen}
          onToggleMobile={() => setMobileSidebarOpen((open) => !open)}
        />

        <div className="body">
          <Sidebar
            layers={layers}
            onToggle={toggleLayer}
            spatial={spatial}
            wells={wells}
            blocks={blocks}
            onOpenAll3d={openAllWells3d}
            mobileOpen={mobileSidebarOpen}
            onMobileClose={() => setMobileSidebarOpen(false)}
          />

          <MapView
            wells={wells}
            blocks={blocks}
            sites={sites}
            layers={layers}
            spatial={spatial}
            selectedId={selectedId}
            onSelectWell={setSelectedId}
            onWellScopeChange={setWellScope}
            nav={nav}
            overlays={
              <>
                <PickBanner />
                <ErrorBoundary
                  key={`story-${storyRun.current}`}
                  name="Mode cerita"
                  inline
                >
                  <StoryMode
                    wells={wells}
                    blocks={blocks}
                    sites={sites}
                    core={{ layers, set: setLayers }}
                  />
                </ErrorBoundary>
                <PresentationOverlay core={layers} />
              </>
            }
          >
            <ErrorBoundary name="Tabel atribut" inline>
              <AttributeTable />
            </ErrorBoundary>
          </MapView>

          {selectedWell ? (
            <WellPanel
              well={selectedWell}
              wells={wellScope?.wells ?? []}
              onClose={() => setSelectedId(null)}
              onOpen3d={openSite3d}
              onOpenCrossSection={(wellAId, wellBId) =>
                setCrossSection({ wellAId, wellBId })
              }
            />
          ) : (
            <ErrorBoundary name="Panel detail" inline>
              <FeatureInspector />
            </ErrorBoundary>
          )}
        </div>

        {/* Dialog layar penuh: dimuat malas, masing-masing dibungkus pembatas kesalahan */}
        <Suspense fallback={<DialogLoading />}>
          {crossSection && (
            <ErrorBoundary
              name="Penampang 2D"
              onClose={() => setCrossSection(null)}
            >
              <CrossSectionView
                wells={wellScope?.wells ?? []}
                wellAId={crossSection.wellAId}
                wellBId={crossSection.wellBId}
                onChangeWells={(a, b) =>
                  setCrossSection({ wellAId: a, wellBId: b })
                }
                onClose={() => setCrossSection(null)}
              />
            </ErrorBoundary>
          )}

          {viewerScope && (
            <ErrorBoundary
              name="Penampil 3D"
              onClose={() => setViewerScope(null)}
            >
              <Viewer3D
                wells={viewerScope.wells}
                groups={viewerScope.groups}
                scopeName={viewerScope.name}
                focusId={viewerScope.focusId}
                onClose={() => setViewerScope(null)}
              />
            </ErrorBoundary>
          )}

          {activeDialog && (
            <ErrorBoundary
              key={dialog}
              name={activeDialog.name}
              onClose={closeDialog}
            >
              {activeDialog.node}
            </ErrorBoundary>
          )}
        </Suspense>

        <WelcomeCard spatial={spatial} onOpenDialog={handleAction} />
        <Toaster />
      </div>
    </StrataProvider>
  );
}

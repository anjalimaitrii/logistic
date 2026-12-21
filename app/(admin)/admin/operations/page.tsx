"use client";

import { useState, useEffect } from "react";
import AdminLayout from "@/components/admin/AdminLayout";
import StatCard from "@/components/admin/StatCard";
import CommonTable from "@/components/admin/CommonTable";
import DateRangeFilter from "@/components/admin/DateRangeFilter";
import OperationAssignmentDrawer from "@/components/admin/OperationAssignmentDrawer";
import ExportExcelButton from "@/components/admin/ExportExcelButton";
import { downloadExcel, excelFileName, numCell } from "@/lib/excelExport";
import { Truck, Users, Clock, AlertTriangle, Eye, Edit2, ChevronRight, Search } from "lucide-react";
import { bookingService } from "@/services/bookingService";
import { assignmentService } from "@/services/assignmentService";
import { settlementService } from "@/services/settlementService";
import { isTripCompleted } from "@/lib/tripCompletion";
import { clientNameOf, companyNameOf } from "@/lib/bookingParty";
import { cleanDriverName } from "@/services/liveTrackingService";
import { formatDate, inDateRange, todayAppDateKey } from "@/lib/datetime";

export default function AdminOperations() {
  const [selectedJob, setSelectedJob] = useState<any | null>(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [bookings, setBookings] = useState<any[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [companyFilter, setCompanyFilter] = useState("all");
  const [clientFilter, setClientFilter] = useState("all");
  // Created-date range (YYYY-MM-DD), each end optional.
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [assignments, setAssignments] = useState<any[]>([]);
  const [settlements, setSettlements] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    loadBookings();
  }, []);

  const loadBookings = async () => {
    try {
      setIsLoading(true);
      const [bookingsData, assignmentsData, settlementsData] = await Promise.all([
        bookingService.getAll(),
        assignmentService.getAll(),
        settlementService.getAll().catch(() => [])
      ]);

      const all = bookingsData || [];
      const visible = all.filter((b: any) => {
        const s = b.status?.toLowerCase();
        if (["cancelled", "rejected"].includes(s)) return false;
        // Without-tax secret jobs leave operations once completed — they move to
        // the secret section (Completed Without Tax Jobs).
        if (b.isSecret === true && b.withTax === false) {
          const ts = (b.tripStatus || "").toLowerCase();
          if (ts === "completed" || ts === "delivered") return false;
        }
        return true;
      });

      setBookings(visible);
      setAssignments(assignmentsData || []);
      setSettlements(settlementsData || []);
    } catch (error) {
      console.error("Failed to load operations data:", error);
    } finally {
      setIsLoading(false);
    }
  };

  const handleAssignJob = async (assignmentData: any) => {
    if (!selectedJob) return;
    try {
      // No GPS capture here any more. Assigning to an offloading/returning driver
      // no longer ends their current trip — it retargets it to this job's pickup
      // (CR-VL-001 §3) — so there is no end point to freeze, and the empty
      // distance is entered by the accountant rather than measured.
      const payload = {
        bookingId: selectedJob._id,
        truckId: assignmentData.truckId,
        driverId: assignmentData.driverId,
        driverName: assignmentData.driver,
        truckNumber: assignmentData.truckNumber,
        truckHealth: assignmentData.truckHealth,
        collectionArea: assignmentData.collection,
      };

      if (selectedJob.assignment) {
        // Update existing assignment
        await assignmentService.update(selectedJob._id, payload);
      } else {
        // Create new assignment
        await assignmentService.create(payload);
      }

      setIsDrawerOpen(false);
      loadBookings();
    } catch (error) {
      console.error("Failed to assign job:", error);
      alert("Failed to assign fleet unit");
    }
  };

  // The page's working set — cards count from this same set so they always
  // match what the table can show. A trip with a queued next job is still on the
  // road (it is driving the empty leg to that job's pickup), so it stays here.
  const pageBookings = bookings.filter(b => !isTripCompleted(b));

  const isAssigned = (b: any): boolean =>
    !!assignments.find(a => (a.bookingId?._id || a.bookingId) === b._id);

  const inTransitStatuses = ["started", "loading", "departed", "reached", "offloading", "returning"];

  const kpis = [
    { label: "Total Finalized", value: pageBookings.length.toString(), icon: <Truck className="w-5 h-5 text-primary" />, subText: "Ready for operations", trend: "Live", variant: "primary" as const },
    { label: "Unassigned", value: pageBookings.filter(b => !isAssigned(b)).length.toString(), icon: <AlertTriangle className="w-5 h-5 text-rose-500" />, subText: "Needs driver/truck", trend: "Critical", variant: "danger" as const },
    { label: "Assigned", value: pageBookings.filter(isAssigned).length.toString(), icon: <Users className="w-5 h-5 text-emerald-500" />, subText: "Fleet coordinated", trend: "Ready", variant: "success" as const },
    { label: "In Transit", value: pageBookings.filter(b => inTransitStatuses.includes((b.tripStatus || "").toLowerCase())).length.toString(), icon: <Clock className="w-5 h-5 text-amber-500" />, subText: "On the road", trend: "Tracking", variant: "warning" as const },
  ];

  // Derive unique companies and clients for filter dropdowns
  const uniqueCompanies = Array.from(new Set(
    pageBookings.map(b => companyNameOf(b)).filter(Boolean)
  )) as string[];

  const uniqueClients = Array.from(new Set(
    pageBookings.map(b => clientNameOf(b)).filter(Boolean)
  )) as string[];

  const filteredBookings = pageBookings.filter(b => {
    const pickupCity = b.pickupLocations?.[0]?.address?.city || b.pickup?.address?.city || "";
    const dropoffCity = b.dropoffLocations?.[0]?.address?.city || b.dropoff?.address?.city || "";
    const matchesSearch =
      b._id?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      b.tripId?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      clientNameOf(b).toLowerCase().includes(searchQuery.toLowerCase()) ||
      pickupCity.toLowerCase().includes(searchQuery.toLowerCase()) ||
      dropoffCity.toLowerCase().includes(searchQuery.toLowerCase());

    const matchesStatus = statusFilter === "all" || b.status === statusFilter;
    const matchesCompany = companyFilter === "all" || companyNameOf(b) === companyFilter;
    const matchesClient = clientFilter === "all" || clientNameOf(b) === clientFilter;
    const matchesDate = inDateRange(b.createdAt || b.metadata?.createdAt, dateFrom, dateTo);

    return matchesSearch && matchesStatus && matchesCompany && matchesClient && matchesDate;
  });

  const tableData = filteredBookings.map(b => {
    const assignment = assignments.find(a => (a.bookingId?._id || a.bookingId) === b._id);
    const settlement = settlements.find(s => (s.bookingId?._id || s.bookingId) === b._id);
    return {
      id: b.tripId || b._id.substring(b._id.length - 6).toUpperCase(),
      companyName: companyNameOf(b, b.metadata?.client ? "Admin Booking" : "Direct Booking"),
      clientName: clientNameOf(b, "N/A"),
      route: [
        ...(b.pickupLocations?.length ? b.pickupLocations : b.pickup ? [b.pickup] : []).map((l: any) => l.address?.city).filter(Boolean),
        ...(b.dropoffLocations?.length ? b.dropoffLocations : b.dropoff ? [b.dropoff] : []).map((l: any) => l.address?.city).filter(Boolean),
      ] as string[],
      status: assignment ? "Assigned" : "Unassigned",
      // Who it went to, so the board answers that without opening each row.
      driverName: assignment?.driverName ? cleanDriverName(assignment.driverName) : "",
      truckNumber: assignment?.truckNumber || "",
      weight: b.cargoDetails?.weight,
      goodsType: b.cargoDetails?.goodsType,
      date: formatDate(b.createdAt || b.metadata?.createdAt) || "—",
      // Stored as YYYY-MM-DD; shown the way every other date in the app reads.
      scheduleDate: formatDate(b.cargoDetails?.loadingDate) || b.cargoDetails?.loadingDate || "—",
      type: assignment ? "success" : "unassigned",
      // Existence is not approval. A draft settlement (or one whose approval is
      // blocked by an unattributed empty leg) must not lock the assignment drawer.
      isApproved: settlement?.status === "Approved",
      raw: { ...b, assignment, isApproved: settlement?.status === "Approved" }
    };
  });

  // Every row the filters let through, not just the page on screen.
  const exportExcel = () =>
    downloadExcel(excelFileName("operations", dateFrom, dateTo, todayAppDateKey()), [{
      name: "Operations",
      columns: ["Job ID", "Date", "Schedule", "Company", "Client", "Route", "Status", "Driver", "Truck", "Weight (kg)", "Goods Type"],
      rows: tableData.map(r => [
        r.id, r.date, r.scheduleDate, r.companyName, r.clientName, r.route.join(" → "),
        r.status, r.driverName, r.truckNumber, numCell(r.weight),
        Array.isArray(r.goodsType) ? r.goodsType.join(", ") : (r.goodsType || ""),
      ]),
    }]);

  const columns = [
    { label: "Job ID", key: "id", render: (val: string) => <span className="font-semibold text-primary">#{val}</span> },
    {
      // The day the booking was created.
      label: "Date",
      key: "date",
      render: (val: string) => <span className="text-[11px] font-medium text-slate-500 whitespace-nowrap">{val}</span>
    },
    {
      label: "Company & Client",
      key: "companyName",
      render: (val: string, row: any) => (
        <div className="flex flex-col gap-0.5">
          <span className="text-[13px] font-bold text-slate-900">{val}</span>
          <span className="text-[10px] font-medium text-slate-400 ml-0.5 capitalize">{row.clientName}</span>
        </div>
      )
    },
    {
      label: "Route", key: "route",
      render: (val: string[]) => {
        const cities = Array.isArray(val) ? val : [val];
        return (
          <div className="relative group inline-flex items-center gap-1">
            <span className="text-[11px] font-medium text-slate-600 italic">{cities[0]}</span>
            {cities.length > 1 && <span className="text-slate-300 text-[10px] font-bold">→</span>}
            {cities.length > 2 && <span className="text-[11px] text-slate-400 italic">...</span>}
            {cities.length > 2 && <span className="text-slate-300 text-[10px] font-bold">→</span>}
            {cities.length > 1 && <span className="text-[11px] font-medium text-slate-600 italic">{cities[cities.length - 1]}</span>}
            {cities.length > 2 && (
              <div className="absolute bottom-full left-0 mb-1.5 hidden group-hover:block z-50 bg-slate-900 text-white text-[10px] font-medium px-2.5 py-1.5 rounded-lg whitespace-nowrap shadow-xl pointer-events-none">
                {cities.join(" → ")}
                <div className="absolute top-full left-3 border-4 border-transparent border-t-slate-900" />
              </div>
            )}
          </div>
        );
      }
    },
    {
      label: "Status",
      key: "status",
      render: (val: string, row: any) => (
        <div className="flex flex-col items-start gap-1">
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[9px] font-medium uppercase tracking-widest ${row.type === "success" ? "bg-emerald-50 text-emerald-600" : "bg-neutral-50 text-neutral-400"
              }`}
          >
            <span className={`w-1 h-1 rounded-full ${row.type === "success" ? "bg-emerald-500" : "bg-neutral-400"}`} />
            {val}
          </span>
          {row.driverName && (
            <span className="text-[10px] font-semibold text-slate-700 leading-tight">
              {row.driverName}
              {row.truckNumber && (
                <span className="font-medium text-neutral-400"> · {row.truckNumber}</span>
              )}
            </span>
          )}
        </div>
      ),
    },
    {
      label: "Payload", key: "weight", render: (val: string, row: any) => (
        <div className="flex flex-col">
          <span className="text-slate-900 font-bold">{val ? `${val} kg` : "—"}</span>
          <span className="text-[9px] text-neutral-400 uppercase font-bold tracking-tighter">{Array.isArray(row.goodsType) ? row.goodsType.join(", ") : row.goodsType}</span>
        </div>
      )
    },
    { label: "Schedule", key: "scheduleDate", render: (val: string) => <span className="font-medium text-neutral-500 whitespace-nowrap">{val}</span> },
    {
      label: "Actions",
      key: "actions",
      align: "center" as const,
      render: (val: any, row: any) => (
        <div className="flex gap-2 justify-center">
          {row.raw.assignment ? (
            <button
              onClick={() => {
                setSelectedJob(row.raw);
                setIsDrawerOpen(true);
              }}
              className="px-3 py-1.5 bg-white border border-neutral-100 text-neutral-400 rounded-lg text-[10px] font-bold uppercase tracking-widest hover:text-primary hover:border-primary/20 transition-all flex items-center gap-2"
            >
              <Eye className="w-3 h-3" />
              View
            </button>
          ) : (
            <button
              onClick={() => {
                setSelectedJob(row.raw);
                setIsDrawerOpen(true);
              }}
              className="px-3 py-1.5 bg-primary text-white rounded-lg text-[10px] font-bold uppercase tracking-widest hover:scale-[1.02] active:scale-[0.98] transition-all shadow-md shadow-primary/10 flex items-center gap-2"
            >
              <Edit2 className="w-3 h-3" />
              Assign
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <AdminLayout>
      <div className="p-6 space-y-8 font-sans">
        {/* Header Section */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-[9px] text-neutral-400 mb-1 font-medium uppercase tracking-widest">
              <span className="hover:text-primary cursor-pointer transition-colors">Admin</span>
              <ChevronRight className="w-2.5 h-2.5" />
              <span className="text-primary/80">Operations</span>
            </div>
            <h1 className="text-lg md:text-xl font-semibold tracking-tight text-slate-900">Logistics Operations</h1>
            <p className="text-[11px] text-neutral-400 mt-0.5">Manage driver assignments and fleet coordination.</p>
          </div>
        </div>

        {/* Dashboard Stats */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {kpis.map((kpi, i) => (
            <StatCard key={i} {...kpi} />
          ))}
        </div>

        {/* Active Jobs Table */}
        <CommonTable
          pageSize={10}
          title="Operation Ready Jobs"
          icon="📦"
          columns={columns}
          data={tableData}
          onRowClick={(row) => {
            setSelectedJob(row.raw);
            setIsDrawerOpen(true);
          }}
          action={
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search ID, city..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-9 pr-3 py-2 bg-slate-50 border border-slate-100 rounded-xl text-[11px] focus:outline-none focus:ring-2 focus:ring-primary/20 w-40 transition-all"
                />
              </div>
              <select
                value={companyFilter}
                onChange={(e) => setCompanyFilter(e.target.value)}
                className="px-3 py-2 bg-slate-50 border border-slate-100 rounded-xl text-[11px] font-bold text-slate-600 focus:outline-none focus:ring-2 focus:ring-primary/20 cursor-pointer max-w-40"
              >
                <option value="all">All Companies</option>
                {uniqueCompanies.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
              <select
                value={clientFilter}
                onChange={(e) => setClientFilter(e.target.value)}
                className="px-3 py-2 bg-slate-50 border border-slate-100 rounded-xl text-[11px] font-bold text-slate-600 focus:outline-none focus:ring-2 focus:ring-primary/20 cursor-pointer max-w-40"
              >
                <option value="all">All Clients</option>
                {uniqueClients.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
              <DateRangeFilter from={dateFrom} to={dateTo} onChange={(f, t) => { setDateFrom(f); setDateTo(t); }} />
              <ExportExcelButton onExport={exportExcel} disabled={isLoading || tableData.length === 0} />
              <div className="bg-emerald-50 text-emerald-600 px-3 py-1.5 rounded-xl text-[10px] font-bold uppercase tracking-widest border border-emerald-100 flex items-center gap-2">
                <div className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                {filteredBookings.length} Result{filteredBookings.length !== 1 ? 's' : ''}
              </div>
            </div>
          }
        />


        {/* Assignment Drawer */}
        {isDrawerOpen && (
          <OperationAssignmentDrawer
            isOpen={isDrawerOpen}
            onClose={() => {
              setIsDrawerOpen(false);
              loadBookings();
            }}
            job={selectedJob}
            onSubmit={handleAssignJob}
          />
        )}

      </div>
    </AdminLayout>
  );
}

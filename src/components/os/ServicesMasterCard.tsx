"use client";

import React, { useMemo, useState } from "react";
import { ServiceDefinition, PricingType } from "@/data/servicesData";
import { Check, Edit2, Plus, Search, Trash2, X } from "lucide-react";

interface ServicesMasterCardProps {
  services: ServiceDefinition[];
  onAddService: (item: ServiceDefinition) => void;
  onUpdateService: (serviceId: string, patch: Partial<ServiceDefinition>) => void;
  onDeleteService: (serviceId: string) => void;
}

const DEFAULT_UNITS: Array<"UNT" | "MIN" | "HRS" | "REEL"> = ["UNT", "MIN", "HRS", "REEL"];

function inferUnit(srv: ServiceDefinition): "UNT" | "MIN" | "HRS" | "REEL" {
  if (srv.unitName) return srv.unitName;
  if (srv.pricingType === "per_minute") return "MIN";
  if (srv.pricingType === "per_hour") return "HRS";
  if (srv.category === "reel") return "REEL";
  return "UNT";
}

function getPricingUnitLabel(srv: ServiceDefinition): string {
  const unit = inferUnit(srv);
  if (unit === "MIN") return "પ્રતિ મિનિટ રેટ";
  if (unit === "HRS") return "પ્રતિ કલાક રેટ";
  if (unit === "REEL") return "પ્રતિ રીલ રેટ";
  return "ફિક્સ / યુનિટ";
}

function getEffectiveRate(srv: ServiceDefinition): number {
  const unit = inferUnit(srv);
  if (unit === "MIN" && srv.ratePerMinute) return srv.ratePerMinute;
  if (unit === "HRS" && srv.ratePerHour) return srv.ratePerHour;
  return srv.basePriceINR ?? 0;
}

export default function ServicesMasterCard({
  services,
  onAddService,
  onUpdateService,
  onDeleteService,
}: ServicesMasterCardProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [regionFilter, setRegionFilter] = useState<"all" | "indian" | "foreign">("all");

  // Add New Form
  const [isAdding, setIsAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const [newRegion, setNewRegion] = useState<"indian" | "foreign">("indian");
  const [newUnit, setNewUnit] = useState<"UNT" | "MIN" | "HRS" | "REEL">("UNT");
  const [newRate, setNewRate] = useState("2500");
  const [newClientDays, setNewClientDays] = useState("4");
  const [newEditorDays, setNewEditorDays] = useState("2");
  const [newSac, setNewSac] = useState("998386");
  const [newGst, setNewGst] = useState("0");

  // Edit Existing Item
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editRegion, setEditRegion] = useState<"indian" | "foreign">("indian");
  const [editUnit, setEditUnit] = useState<"UNT" | "MIN" | "HRS" | "REEL">("UNT");
  const [editRate, setEditRate] = useState("");
  const [editClientDays, setEditClientDays] = useState("");
  const [editEditorDays, setEditEditorDays] = useState("");
  const [editSac, setEditSac] = useState("998386");
  const [editGst, setEditGst] = useState("0");

  const filteredServices = useMemo(() => {
    return services.filter((srv) => {
      if (regionFilter !== "all" && srv.region !== regionFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          srv.name.toLowerCase().includes(q) ||
          (srv.sacCode || "").toLowerCase().includes(q) ||
          inferUnit(srv).toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [services, regionFilter, searchQuery]);

  const mapUnitToPricingType = (unit: "UNT" | "MIN" | "HRS" | "REEL"): PricingType => {
    if (unit === "MIN") return "per_minute";
    if (unit === "HRS") return "per_hour";
    return "fixed";
  };

  const handleCreateService = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    const rate = Math.max(0, Number(newRate) || 0);
    const clientDays = Math.max(1, Number(newClientDays) || 4);
    const editorDays = Math.max(1, Number(newEditorDays) || 2);
    const gstPercent = Math.max(0, Number(newGst) || 0);
    const pricingType = mapUnitToPricingType(newUnit);

    const item: ServiceDefinition = {
      id: `srv_${Date.now()}`,
      name: newName.trim(),
      region: newRegion,
      editorDays,
      clientDays,
      description: `${newName.trim()} (${newUnit})`,
      category: newUnit === "REEL" ? "reel" : "other",
      basePriceINR: rate,
      pricingType,
      ratePerMinute: newUnit === "MIN" ? rate : undefined,
      ratePerHour: newUnit === "HRS" ? rate : undefined,
      unitName: newUnit,
      sacCode: newSac.trim() || "998386",
      gstPercent,
    };
    onAddService(item);
    setNewName("");
    setNewRate("2500");
    setIsAdding(false);
  };

  const startEditing = (srv: ServiceDefinition) => {
    const unit = inferUnit(srv);
    setEditingId(srv.id);
    setEditName(srv.name);
    setEditRegion(srv.region);
    setEditUnit(unit);
    setEditRate(String(getEffectiveRate(srv)));
    setEditClientDays(String(srv.clientDays || 4));
    setEditEditorDays(String(srv.editorDays || 2));
    setEditSac(srv.sacCode || "998386");
    setEditGst(String(srv.gstPercent ?? 0));
  };

  const saveEdit = (srv: ServiceDefinition) => {
    const rate = Math.max(0, Number(editRate) || 0);
    const pricingType = mapUnitToPricingType(editUnit);
    onUpdateService(srv.id, {
      name: editName.trim() || srv.name,
      region: editRegion,
      unitName: editUnit,
      pricingType,
      basePriceINR: rate,
      ratePerMinute: editUnit === "MIN" ? rate : undefined,
      ratePerHour: editUnit === "HRS" ? rate : undefined,
      clientDays: Math.max(1, Number(editClientDays) || srv.clientDays),
      editorDays: Math.max(1, Number(editEditorDays) || srv.editorDays),
      sacCode: editSac.trim() || "998386",
      gstPercent: Math.max(0, Number(editGst) || 0),
    });
    setEditingId(null);
  };

  return (
    <div className="bg-white border border-black/[0.06] rounded-[18px] p-5 shadow-sm flex flex-col">
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <div>
          <h4 className="text-[14px] font-bold text-[#1d1d1f]">
            સર્વિસ અને રેટ માસ્ટર (MyBillBook Items Catalog)
          </h4>
          <p className="text-[11px] text-[#86868b] mt-0.5">
            બિલ અને બુકિંગમાં વપરાતી તમામ સર્વિસ, યુનિટ (MIN/HRS/REEL/UNT), SAC અને રેટ અહીં મેનેજ કરો
          </p>
        </div>
        <button
          type="button"
          onClick={() => setIsAdding((v) => !v)}
          className="px-3.5 py-2 rounded-xl bg-[#4c1c36] hover:bg-[#3a1428] text-white text-[11px] font-bold flex items-center gap-1.5 transition-all shadow-sm cursor-pointer"
        >
          {isAdding ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
          {isAdding ? "બંધ કરો" : "નવી સર્વિસ ઉમેરો"}
        </button>
      </div>

      {/* Add Service Form */}
      {isAdding && (
        <form
          onSubmit={handleCreateService}
          className="mb-4 p-4 rounded-xl bg-[#fcf9fb] border border-[#4c1c36]/15 space-y-3"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="sm:col-span-2">
              <label className="block text-[10px] font-bold text-[#4c1c36] uppercase tracking-wider mb-1">
                સર્વિસ / આઈટમનું નામ *
              </label>
              <input
                type="text"
                required
                placeholder="દા.ત. Govt. Event Videography અથવા Pre-Wedding Teaser"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-white border border-black/15 text-[12px] font-medium text-[#1d1d1f] outline-none focus:border-[#4c1c36]"
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold text-[#86868b] mb-1">પ્રકાર (Region)</label>
              <select
                value={newRegion}
                onChange={(e) => setNewRegion(e.target.value as "indian" | "foreign")}
                className="w-full px-2.5 py-2 rounded-lg bg-white border border-black/15 text-[12px] font-semibold text-[#1d1d1f]"
              >
                <option value="indian">ઈન્ડિયન (Indian)</option>
                <option value="foreign">ફોરેન (Foreign)</option>
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-bold text-[#86868b] mb-1">યુનિટ (Unit)</label>
              <select
                value={newUnit}
                onChange={(e) => setNewUnit(e.target.value as "UNT" | "MIN" | "HRS" | "REEL")}
                className="w-full px-2.5 py-2 rounded-lg bg-white border border-black/15 text-[12px] font-semibold text-[#1d1d1f]"
              >
                {DEFAULT_UNITS.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-bold text-[#86868b] mb-1">રેટ (₹)</label>
              <input
                type="number"
                min={0}
                value={newRate}
                onChange={(e) => setNewRate(e.target.value)}
                className="w-full px-2.5 py-2 rounded-lg bg-white border border-black/15 text-[12px] font-bold text-[#1d1d1f]"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] font-bold text-[#86868b] mb-1">એડિટર દિવસ</label>
                <input
                  type="number"
                  min={1}
                  value={newEditorDays}
                  onChange={(e) => setNewEditorDays(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg bg-white border border-black/15 text-[12px] font-semibold text-[#1d1d1f]"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-[#86868b] mb-1">ડિલિવરી દિવસ</label>
                <input
                  type="number"
                  min={1}
                  value={newClientDays}
                  onChange={(e) => setNewClientDays(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg bg-white border border-black/15 text-[12px] font-semibold text-[#1d1d1f]"
                />
              </div>
            </div>

            <div>
              <label className="block text-[10px] font-bold text-[#86868b] mb-1">HSN / SAC કોડ</label>
              <input
                type="text"
                value={newSac}
                onChange={(e) => setNewSac(e.target.value)}
                placeholder="998386"
                className="w-full px-2.5 py-2 rounded-lg bg-white border border-black/15 text-[12px] font-mono text-[#1d1d1f]"
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold text-[#86868b] mb-1">GST %</label>
              <select
                value={newGst}
                onChange={(e) => setNewGst(e.target.value)}
                className="w-full px-2.5 py-2 rounded-lg bg-white border border-black/15 text-[12px] font-semibold text-[#1d1d1f]"
              >
                <option value="0">0% (Exempt / Composite)</option>
                <option value="18">18% (9% CGST + 9% SGST)</option>
              </select>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setIsAdding(false)}
              className="px-3 py-1.5 rounded-lg border border-black/10 text-[11px] font-semibold text-[#6e6e73]"
            >
              રદ કરો
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 rounded-lg bg-[#4c1c36] text-white text-[11px] font-bold"
            >
              સર્વિસ સેવ કરો
            </button>
          </div>
        </form>
      )}

      {/* Search & Region Filter */}
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <div className="relative flex-1 min-w-[180px]">
          <Search className="w-3.5 h-3.5 text-[#86868b] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="સર્વિસ અથવા SAC શોધો..."
            className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-[#f5f5f7] border border-black/[0.06] text-[12px] text-[#1d1d1f] outline-none focus:border-[#4c1c36]"
          />
        </div>
        <div className="flex items-center bg-[#f5f5f7] p-1 rounded-xl text-[11px] font-semibold">
          {(["all", "indian", "foreign"] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRegionFilter(r)}
              className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
                regionFilter === r
                  ? "bg-white text-[#4c1c36] shadow-xs"
                  : "text-[#6e6e73] hover:text-[#1d1d1f]"
              }`}
            >
              {r === "all" ? `બધા (${services.length})` : r === "indian" ? "ઈન્ડિયન" : "ફોરેન"}
            </button>
          ))}
        </div>
      </div>

      {/* Catalog List */}
      <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1 custom-scrollbar">
        {filteredServices.length === 0 ? (
          <div className="py-10 text-center text-[12px] text-[#86868b]">
            કોઈ સર્વિસ મળી નથી.
          </div>
        ) : (
          filteredServices.map((srv) => {
            const isEditing = editingId === srv.id;
            const unit = inferUnit(srv);
            const rate = getEffectiveRate(srv);

            if (isEditing) {
              return (
                <div
                  key={srv.id}
                  className="p-3 rounded-xl bg-[#fcf9fb] border border-[#4c1c36]/25 space-y-2.5"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="sm:col-span-2 px-2.5 py-1.5 rounded-lg bg-white border border-black/15 text-[12px] font-bold text-[#1d1d1f]"
                    />
                    <select
                      value={editRegion}
                      onChange={(e) => setEditRegion(e.target.value as "indian" | "foreign")}
                      className="px-2 py-1.5 rounded-lg bg-white border border-black/15 text-[11px] font-semibold"
                    >
                      <option value="indian">ઈન્ડિયન (Indian)</option>
                      <option value="foreign">ફોરેન (Foreign)</option>
                    </select>
                    <select
                      value={editUnit}
                      onChange={(e) => setEditUnit(e.target.value as "UNT" | "MIN" | "HRS" | "REEL")}
                      className="px-2 py-1.5 rounded-lg bg-white border border-black/15 text-[11px] font-semibold"
                    >
                      {DEFAULT_UNITS.map((u) => (
                        <option key={u} value={u}>
                          Unit: {u}
                        </option>
                      ))}
                    </select>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-bold text-[#86868b]">₹</span>
                      <input
                        type="number"
                        min={0}
                        value={editRate}
                        onChange={(e) => setEditRate(e.target.value)}
                        className="w-full px-2 py-1.5 rounded-lg bg-white border border-black/15 text-[12px] font-bold"
                        placeholder="Rate"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <input
                        type="number"
                        min={1}
                        value={editEditorDays}
                        onChange={(e) => setEditEditorDays(e.target.value)}
                        className="px-2 py-1.5 rounded-lg bg-white border border-black/15 text-[11px]"
                        title="Editor Days"
                        placeholder="એડિટર"
                      />
                      <input
                        type="number"
                        min={1}
                        value={editClientDays}
                        onChange={(e) => setEditClientDays(e.target.value)}
                        className="px-2 py-1.5 rounded-lg bg-white border border-black/15 text-[11px]"
                        title="Delivery Days"
                        placeholder="ડિલિવરી"
                      />
                    </div>
                    <input
                      type="text"
                      value={editSac}
                      onChange={(e) => setEditSac(e.target.value)}
                      className="px-2 py-1.5 rounded-lg bg-white border border-black/15 text-[11px] font-mono"
                      placeholder="SAC 998386"
                    />
                    <select
                      value={editGst}
                      onChange={(e) => setEditGst(e.target.value)}
                      className="px-2 py-1.5 rounded-lg bg-white border border-black/15 text-[11px] font-semibold"
                    >
                      <option value="0">GST 0%</option>
                      <option value="18">GST 18%</option>
                    </select>
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      className="px-2.5 py-1 rounded-lg bg-black/5 text-[11px] font-semibold text-[#6e6e73]"
                    >
                      રદ કરો
                    </button>
                    <button
                      type="button"
                      onClick={() => saveEdit(srv)}
                      className="px-3 py-1 rounded-lg bg-[#047857] text-white text-[11px] font-bold flex items-center gap-1"
                    >
                      <Check className="w-3.5 h-3.5" />
                      અપડેટ કરો
                    </button>
                  </div>
                </div>
              );
            }

            return (
              <div
                key={srv.id}
                className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#f9f9fb] border border-black/[0.04] hover:border-black/[0.1] transition-all"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <p className="text-[12px] font-bold text-[#1d1d1f] truncate">{srv.name}</p>
                    <span className="px-1.5 py-0.5 rounded bg-black/[0.05] text-[9px] font-bold text-[#6e6e73] uppercase">
                      {srv.region === "foreign" ? "Foreign" : "India"} · {unit}
                    </span>
                    {srv.sacCode && (
                      <span className="px-1.5 py-0.5 rounded bg-[#4c1c36]/8 text-[9px] font-mono text-[#4c1c36]">
                        SAC {srv.sacCode}
                      </span>
                    )}
                  </div>
                  <p className="text-[10px] text-[#86868b] mt-0.5">
                    એડિટર: {srv.editorDays} દિવસ · ડિલિવરી: {srv.clientDays} દિવસ ·{" "}
                    <span className="text-[#4c1c36] font-semibold">
                      {getPricingUnitLabel(srv)}
                    </span>
                    {(srv.gstPercent ?? 0) > 0 ? ` · GST ${srv.gstPercent}%` : ""}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-[13px] font-bold text-[#1d1d1f] font-mono mr-1">
                    ₹{rate.toLocaleString("en-IN")}
                  </span>
                  <button
                    type="button"
                    onClick={() => startEditing(srv)}
                    className="p-1.5 rounded-lg text-[#6e6e73] hover:text-[#4c1c36] hover:bg-black/5 cursor-pointer"
                    title="સર્વિસ અને ભાવ સુધારો"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (confirm(`"${srv.name}" સર્વિસ કાઢી નાખવી છે?`)) {
                        onDeleteService(srv.id);
                      }
                    }}
                    className="p-1.5 rounded-lg text-[#6e6e73] hover:text-red-600 hover:bg-red-50 cursor-pointer"
                    title="સર્વિસ દૂર કરો"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

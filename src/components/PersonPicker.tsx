import { useEffect, useState, type ReactNode } from "react";
import {
  fetchCategories,
  fetchMembers,
  fetchTowns,
  fetchUnits,
  type Member,
} from "@/lib/db";


export type Person = {
  category: string;
  town: string;
  unit: string;
  name: string;
  tax_id: string;
};

type Props = {
  value: Person;
  onChange: (p: Person) => void;
  /** 標示已報名者：報名頁停用、查詢頁則反之 */
  markRegistered?: boolean;
  disabled?: boolean;
  extra?: ReactNode;
};

export function PersonPicker({
  value,
  onChange,
  markRegistered = false,
  disabled,
  extra,
}: Props) {
  const [categories, setCategories] = useState<string[]>([]);
  const [towns, setTowns] = useState<string[]>([]);
  const [units, setUnits] = useState<string[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [registered, setRegistered] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");

  useEffect(() => {
    fetchCategories()
      .then(setCategories)
      .catch((e) => setError(`無法載入類別清單：${e.message}`));
  }, []);

  useEffect(() => {
    if (!value.category) {
      setTowns([]);
      return;
    }
    fetchTowns(value.category)
      .then(setTowns)
      .catch((e) => setError(`無法載入鄉鎮清單：${e.message}`));
  }, [value.category]);

  useEffect(() => {
    if (!value.category || !value.town) {
      setUnits([]);
      return;
    }
    fetchUnits(value.category, value.town)
      .then(setUnits)
      .catch((e) => setError(`無法載入單位清單：${e.message}`));
  }, [value.category, value.town]);

  useEffect(() => {
    if (!value.category || !value.town || !value.unit) {
      setMembers([]);
      setRegistered(new Set());
      return;
    }
    let alive = true;
    fetchMembers(value.category, value.town, value.unit)
      .then((list) => {
        if (!alive) return;
        setMembers(list);
        setRegistered(new Set(list.filter((m) => m.registered).map((m) => m.name)));
        if (list.length === 1 && !value.name) {
          onChange({ ...value, name: list[0]!.name, tax_id: list[0]!.tax_id });
        } else if (value.name) {
          const hit = list.find((m) => m.name === value.name);
          if (hit && hit.tax_id !== value.tax_id) onChange({ ...value, tax_id: hit.tax_id });
        }
      })

      .catch((e) => setError(`無法載入姓名清單：${e.message}`));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value.category, value.town, value.unit]);


  const pick = (patch: Partial<Person>) => onChange({ ...value, ...patch });

  return (
    <>
      <div className="grid3">
        <div className="field">
          <label>
            類別 <span className="req">必填</span>
          </label>
          <select
            className="select"
            disabled={disabled}
            value={value.category}
            onChange={(e) =>
              pick({ category: e.target.value, town: "", unit: "", name: "", tax_id: "" })
            }
          >
            <option value="">請選擇類別</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label>
            鄉鎮 <span className="req">必填</span>
          </label>
          <select
            className="select"
            disabled={disabled || !value.category}
            value={value.town}
            onChange={(e) => pick({ town: e.target.value, unit: "", name: "", tax_id: "" })}
          >
            <option value="">請先選擇類別</option>
            {towns.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label>
            單位／學校 <span className="req">必填</span>
          </label>
          <select
            className="select"
            disabled={disabled || !value.town}
            value={value.unit}
            onChange={(e) => pick({ unit: e.target.value, name: "", tax_id: "" })}
          >
            <option value="">請先選擇鄉鎮</option>
            {units.map((u) => (
              <option key={u} value={u}>
                {u}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid3" style={{ marginTop: 14 }}>
        <div className="field">
          <label>
            姓名 <span className="req">必填</span>
          </label>
          <select
            className="select"
            disabled={disabled || !value.unit}
            value={value.name}
            onChange={(e) => {
              const n = e.target.value;
              pick({ name: n, tax_id: members.find((m) => m.name === n)?.tax_id ?? "" });
            }}

          >

            <option value="">請先選擇單位</option>
            {members.map((m) => {
              const isReg = registered.has(m.name);
              return (
                <option
                  key={m.name}
                  value={m.name}
                  disabled={markRegistered && isReg}
                >
                  {m.name}
                  {isReg ? "（已報名）" : ""}
                </option>
              );
            })}
          </select>
          {markRegistered && value.unit ? (
            <p className="hint">已報名者無法重複報名，請至「查詢‧修改」頁面修改或取消。</p>
          ) : null}
        </div>
        <div className="field">
          <label>統一編號</label>
          <input className="input" value={value.tax_id} readOnly placeholder="選定姓名後自動帶入" />
        </div>
        {extra ?? <div />}
      </div>
      {error ? <p className="err">{error}</p> : null}
    </>
  );
}

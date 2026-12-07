import { useRef, useState, type ChangeEvent } from "react";
import { Camera, Check, ChevronDown, Shirt, Sparkles } from "lucide-react";
import { categoryNames } from "../lib/planner.mjs";

export type GarmentCategory = "tops" | "bottoms" | "one-pieces";
export type FittingGarment = { id: string; title: string; image: string; category: GarmentCategory };
export type FittingSelection = { mode: "single" | "pair"; single: string; tops: string; bottoms: string };

type GarmentPickerProps = {
  title: string;
  value: string;
  options: FittingGarment[];
  onChange: (value: string) => void;
};

function GarmentPicker({ title, value, options, onChange }: GarmentPickerProps) {
  const picker = useRef<HTMLDetailsElement>(null);
  const trigger = useRef<HTMLElement>(null);
  const active = options.find(garment => garment.id === value);

  function close(focusTrigger: boolean) {
    if (picker.current) picker.current.open = false;
    if (focusTrigger) trigger.current?.focus();
  }

  function select(id: string) {
    onChange(id);
    close(true);
  }

  return (
    <div className="fitting-choice">
      <h4>{title}</h4>
      <div className="fitting-garment-photo">
        {active ? <img src={active.image} alt={active.title} /> : <Shirt size={27} aria-hidden="true" />}
      </div>
      <details className="fitting-picker" ref={picker}
        onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) close(false); }}
        onKeyDown={event => {
          if (event.key !== "Escape" || !event.currentTarget.open) return;
          event.preventDefault();
          close(true);
        }}>
        <summary ref={trigger} aria-label={active ? title + " 변경 · " + active.title : title + " 선택"}>
          {active && <img src={active.image} alt="" />}
          <span>{active?.title ?? title + " 선택"}</span>
          <ChevronDown size={15} aria-hidden="true" />
        </summary>
        <div className="fitting-options" role="group" aria-label={title + " 목록"}>
          {options.map(garment => (
            <button key={garment.id} type="button" aria-pressed={value === garment.id} onClick={() => select(garment.id)}>
              <img src={garment.image} alt="" loading="lazy" />
              <span>{garment.title}</span>
              {value === garment.id && <Check size={15} aria-hidden="true" />}
            </button>
          ))}
          {!options.length && <p>{title} 사진을 장롱에 먼저 추가해 주세요.</p>}
          {active && <button type="button" onClick={() => select("")}>선택 해제</button>}
        </div>
      </details>
    </div>
  );
}

type FittingPreviewProps = {
  garments: FittingGarment[];
  selection: FittingSelection;
  onSelectionChange: (selection: FittingSelection) => void;
  onTrySample: () => void;
  readPhoto: (file: File) => Promise<string>;
};

export default function FittingPreview({ garments, selection, onSelectionChange, onTrySample, readPhoto }: FittingPreviewProps) {
  const [confirmedSelection, setConfirmedSelection] = useState<FittingSelection | null>(null);
  const [person, setPerson] = useState("");
  const [photoError, setPhotoError] = useState("");
  const personInput = useRef<HTMLInputElement>(null);
  const pair = selection.mode === "pair";
  const tops = garments.filter(garment => garment.category === "tops");
  const bottoms = garments.filter(garment => garment.category === "bottoms");
  const pieces = pair
    ? [tops.find(garment => garment.id === selection.tops), bottoms.find(garment => garment.id === selection.bottoms)]
    : [garments.find(garment => garment.id === selection.single)];
  const chosen = pieces.filter((garment): garment is FittingGarment => Boolean(garment));
  const ready = chosen.length === pieces.length;
  const showResult = ready && selection === confirmedSelection;

  async function loadPerson(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    if (!file) return;
    event.currentTarget.value = "";
    setPhotoError("");
    try {
      setPerson(await readPhoto(file));
    } catch (error) {
      setPhotoError(error instanceof Error ? error.message : "사진을 불러오지 못했어요.");
    }
  }

  return (
    <section className="fitting-section" id="fitting" aria-labelledby="fitting-title">
      <div className="section-heading">
        <div>
          <h3 id="fitting-title" tabIndex={-1}>가상 착장 미리보기</h3>
          <p>장롱에서 한 벌 또는 상의와 하의를 골라 조합을 확인하세요.</p>
        </div>
        <button className="button secondary" type="button" onClick={onTrySample}>샘플 코디 불러오기</button>
      </div>
      <div className="fitting-layout">
        <div className="fitting-inputs">
          <div className="segmented fitting-mode" role="group" aria-label="입어볼 옷 개수">
            <button type="button" aria-pressed={!pair} onClick={() => onSelectionChange({ ...selection, mode: "single" })}>한 벌</button>
            <button type="button" aria-pressed={pair} onClick={() => onSelectionChange({ ...selection, mode: "pair" })}>상의·하의 함께</button>
          </div>
          <div className={pair ? "fitting-choices fitting-choices-pair" : "fitting-choices"}>
            {pair ? <>
              <GarmentPicker title="상의" value={selection.tops} options={tops} onChange={tops => onSelectionChange({ ...selection, tops })} />
              <GarmentPicker title="하의" value={selection.bottoms} options={bottoms} onChange={bottoms => onSelectionChange({ ...selection, bottoms })} />
            </> : <GarmentPicker title="옷" value={selection.single} options={garments} onChange={single => onSelectionChange({ ...selection, single })} />}
          </div>
          <button className="button primary" type="button" disabled={!ready} onClick={() => setConfirmedSelection(selection)}>
            <Sparkles size={17} aria-hidden="true" />{pair ? "상의·하의 조합 보기" : "옷 미리보기"}
          </button>
          <div className="fitting-reference">
            {person && <img src={person} alt="선택한 참고용 인물 사진" />}
            <button className="button subtle" type="button" onClick={() => personInput.current?.click()}>
              <Camera size={16} aria-hidden="true" />{person ? "참고 사진 변경" : "참고 사진 추가"}
            </button>
            {person && <button className="button subtle" type="button" onClick={() => { setPerson(""); setPhotoError(""); }}>사진 지우기</button>}
            <input ref={personInput} className="sr-only" type="file" accept="image/jpeg,image/png" onChange={loadPerson} aria-label="참고용 인물 사진 업로드" />
          </div>
          <p className="notice">샘플에서는 옷 사진을 조합해 보여줘요. 참고 사진은 이 페이지에서만 열려요.</p>
          {photoError && <p className="form-error" role="alert">{photoError}</p>}
        </div>
        <div className="fitting-result" aria-live="polite">
          {showResult ? <>
            <h3>{pair ? "상의·하의 조합 미리보기" : "선택한 옷 미리보기"}</h3>
            <div className={pair ? "outfit-preview outfit-preview-pair" : "outfit-preview"}>
              {chosen.map(garment => (
                <figure key={garment.id}>
                  <img src={garment.image} alt="" />
                  <figcaption><small>{categoryNames[garment.category]}</small>{garment.title}</figcaption>
                </figure>
              ))}
            </div>
          </> : <div className="result-empty">
            <Sparkles size={32} aria-hidden="true" />
            <h3>고른 옷을 여기서 확인하세요</h3>
            <p>장롱에 옷을 담거나 샘플 코디로 시작할 수 있어요.</p>
          </div>}
          <a className="fitting-service-link" href="https://scene-occasion-style.darkcape5.chatgpt.site/#fitting" target="_blank" rel="noopener noreferrer">
            운영 사이트에서 인물 사진에 입혀보기
          </a>
        </div>
      </div>
    </section>
  );
}

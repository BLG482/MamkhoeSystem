import { useState, type ChangeEvent } from 'react';
import { useNavigate } from 'react-router';
import { ArrowLeft, ArrowRight, Check, Leaf } from 'lucide-react';
import { emptyProfile, type Profile } from '../../types';

const steps = ['Cơ thể bạn', 'Mục tiêu', 'Lịch tập', 'Ăn uống'];
const choiceOptions = {
  goal: [
    { value: 'lose', label: 'Giảm mỡ', detail: 'Tập trung sức khỏe, tiến độ từ tốn' },
    { value: 'gain', label: 'Tăng cơ', detail: 'Xây dựng sức mạnh và cơ bắp' },
    { value: 'maintain', label: 'Duy trì sức khỏe', detail: 'Tạo thói quen vận động ổn định' },
    { value: 'endurance', label: 'Tăng sức bền', detail: 'Cải thiện thể lực tim mạch' },
  ],
  activity: [
    { value: 'low', label: 'Ít vận động', detail: 'Chủ yếu ngồi trong ngày' },
    { value: 'light', label: 'Nhẹ nhàng', detail: 'Đi bộ hoặc tập 1–2 ngày/tuần' },
    { value: 'moderate', label: 'Vừa phải', detail: 'Tập khoảng 3–4 ngày/tuần' },
    { value: 'high', label: 'Năng động', detail: 'Tập luyện thường xuyên' },
  ],
};

export function Survey() {
  const [profile, setProfile] = useState<Profile>(() => {
    try {
      return { ...emptyProfile, ...JSON.parse(localStorage.getItem('mamkhoe-profile') || '{}') };
    } catch {
      return emptyProfile;
    }
  });
  const [step, setStep] = useState(0);
  const [errors, setErrors] = useState<string[]>([]);
  const navigate = useNavigate();

  const set = (key: keyof Profile, value: string | number | string[]) =>
    setProfile((old) => ({ ...old, [key]: value }));

  const toggleEquipment = (value: string) =>
    setProfile((old) => ({
      ...old,
      equipment: old.equipment.includes(value)
        ? old.equipment.filter((item) => item !== value)
        : [...old.equipment, value],
    }));

  const change =
    (key: keyof Profile) => (event: ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
      set(key, event.target.type === 'number' ? Number(event.target.value) : event.target.value);

  const validate = () => {
    const messages: string[] = [];
    if (step === 0) {
      if (!profile.age || profile.age < 10 || profile.age > 100) {
        messages.push('Tuổi cần nằm trong khoảng 10–100.');
      }
      if (!profile.height || profile.height < 100 || profile.height > 230) {
        messages.push('Chiều cao cần nằm trong khoảng 100–230 cm.');
      }
      if (!profile.weight || profile.weight < 25 || profile.weight > 300) {
        messages.push('Cân nặng cần nằm trong khoảng 25–300 kg.');
      }
    }
    if (step === 2 && (!profile.sessions || profile.sessions < 1 || profile.sessions > 7)) {
      messages.push('Hãy chọn từ 1 đến 7 buổi tập mỗi tuần.');
    }
    setErrors(messages);
    return messages.length === 0;
  };

  const next = () => {
    if (!validate()) return;
    if (step < 3) {
      setStep(step + 1);
    } else {
      localStorage.setItem('mamkhoe-profile', JSON.stringify(profile));
      navigate('/ket-qua');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const back = () => {
    if (step === 0) {
      navigate('/');
    } else {
      setStep(step - 1);
      setErrors([]);
    }
  };

  return (
    <section className="survey-page">
      <div className="survey-container">
        <div className="survey-head-meta">
          <span className="eyebrow-tag">LẬP THỰC ĐƠN & LỊCH TẬP RIÊNG</span>
          <span className="survey-counter">BƯỚC {step + 1} / 4</span>
        </div>

        <div className="survey-progress" aria-label={`Tiến độ khảo sát: bước ${step + 1} trên 4`}>
          <div className="progress-track">
            <span style={{ width: `${(step + 1) * 25}%` }} />
          </div>
          <div className="step-labels">
            {steps.map((name, i) => (
              <span key={name} className={i <= step ? 'step-label current' : 'step-label'}>
                {i < step ? <Check size={13} /> : null}
                {name}
              </span>
            ))}
          </div>
        </div>

        <div className="survey-card">
          <div className="survey-heading">
            <span className="eyebrow-tag">
              {['ĐIỂM BẮT ĐẦU', 'ĐIỀU BẠN HƯỚNG TỚI', 'NHỊP SỐNG CỦA BẠN', 'ĐIỀU BẠN THÍCH'][step]}
            </span>
            <h1>
              {
                [
                  'Hãy làm quen với bạn.',
                  'Bạn muốn cảm thấy thế nào?',
                  'Một lịch tập vừa vặn.',
                  'Cùng tìm món hợp khẩu vị.',
                ][step]
              }
            </h1>
            <p>
              {
                [
                  'Thông tin này giúp ước tính năng lượng sát với thể trạng hiện tại.',
                  'Chọn mục tiêu quan trọng nhất với bạn trong giai đoạn này.',
                  'Chọn nhịp tập có thể duy trì đều đặn trong tuần thường ngày.',
                  'Thực đơn lành mạnh nên bắt đầu từ những món bạn thật sự muốn ăn.',
                ][step]
              }
            </p>
          </div>

          {errors.length > 0 && (
            <div className="form-errors" role="alert">
              {errors.map((e) => (
                <p key={e}>{e}</p>
              ))}
            </div>
          )}

          {step === 0 && (
            <div className="form-fields">
              <fieldset>
                <legend>
                  Giới tính <span>(để ước tính năng lượng)</span>
                </legend>
                <div className="choice-row">
                  {[
                    ['female', 'Nữ'],
                    ['male', 'Nam'],
                    ['other', 'Khác / không muốn chia sẻ'],
                  ].map(([v, label]) => (
                    <button
                      type="button"
                      key={v}
                      onClick={() => set('gender', v)}
                      className={`choice-pill ${profile.gender === v ? 'selected' : ''}`}
                      aria-pressed={profile.gender === v}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </fieldset>
              <div className="field-grid three">
                <label>
                  Tuổi
                  <span className="input-unit">
                    <input type="number" min="10" max="100" value={profile.age} onChange={change('age')} />
                    <i>tuổi</i>
                  </span>
                </label>
                <label>
                  Chiều cao
                  <span className="input-unit">
                    <input type="number" min="100" max="230" value={profile.height} onChange={change('height')} />
                    <i>cm</i>
                  </span>
                </label>
                <label>
                  Cân nặng
                  <span className="input-unit">
                    <input type="number" min="25" max="300" value={profile.weight} onChange={change('weight')} />
                    <i>kg</i>
                  </span>
                </label>
              </div>
            </div>
          )}

          {step === 1 && (
            <div className="survey-options">
              {choiceOptions.goal.map((option) => (
                <button
                  type="button"
                  key={option.value}
                  className={`survey-option ${profile.goal === option.value ? 'selected' : ''}`}
                  onClick={() => set('goal', option.value)}
                  aria-pressed={profile.goal === option.value}
                >
                  <span className="option-check">
                    {profile.goal === option.value && <Check size={14} />}
                  </span>
                  <span>
                    <b>{option.label}</b>
                    <small>{option.detail}</small>
                  </span>
                </button>
              ))}
              <fieldset>
                <legend>Mức độ vận động hiện tại</legend>
                <div className="choice-grid">
                  {choiceOptions.activity.map((option) => (
                    <button
                      type="button"
                      key={option.value}
                      className={`survey-option compact ${profile.activity === option.value ? 'selected' : ''}`}
                      onClick={() => set('activity', option.value)}
                      aria-pressed={profile.activity === option.value}
                    >
                      <span>
                        <b>{option.label}</b>
                        <small>{option.detail}</small>
                      </span>
                    </button>
                  ))}
                </div>
              </fieldset>
            </div>
          )}

          {step === 2 && (
            <div className="form-fields">
              <div className="field-grid two">
                <label>
                  Số buổi tập mỗi tuần
                  <select value={profile.sessions} onChange={change('sessions')}>
                    {[1, 2, 3, 4, 5, 6, 7].map((n) => (
                      <option key={n} value={n}>
                        {n} buổi
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Thời gian mỗi buổi
                  <select value={profile.duration} onChange={change('duration')}>
                    {[20, 30, 45, 60, 75].map((n) => (
                      <option key={n} value={n}>
                        {n} phút
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <fieldset>
                <legend>Bạn thường tập ở đâu?</legend>
                <div className="choice-row">
                  {[
                    ['home', 'Tại nhà'],
                    ['gym', 'Phòng gym'],
                  ].map(([v, label]) => (
                    <button
                      type="button"
                      key={v}
                      onClick={() => set('place', v)}
                      className={`choice-pill ${profile.place === v ? 'selected' : ''}`}
                      aria-pressed={profile.place === v}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </fieldset>
              <fieldset>
                <legend>
                  Dụng cụ bạn có <span>(có thể chọn nhiều)</span>
                </legend>
                <div className="choice-row wrap">
                  {['Tạ đơn', 'Dây kháng lực', 'Thảm tập', 'Máy tập', 'Không có'].map((item) => {
                    const selected =
                      item === 'Không có' ? profile.equipment.length === 0 : profile.equipment.includes(item);
                    return (
                      <button
                        type="button"
                        key={item}
                        onClick={() => (item === 'Không có' ? set('equipment', []) : toggleEquipment(item))}
                        className={`choice-pill ${selected ? 'selected' : ''}`}
                        aria-pressed={selected}
                      >
                        {item}
                      </button>
                    );
                  })}
                </div>
              </fieldset>
            </div>
          )}

          {step === 3 && (
            <div className="form-fields">
              <label>
                Bạn thường ăn theo chế độ nào?
                <select value={profile.diet} onChange={change('diet')}>
                  <option value="all">Ăn đa dạng</option>
                  <option value="vegetarian">Ăn chay có trứng / sữa</option>
                  <option value="vegan">Thuần chay</option>
                  <option value="pescatarian">Ăn cá, không ăn thịt</option>
                </select>
              </label>
              <label>
                Thực phẩm dị ứng hoặc muốn tránh <span className="input-hint">Có thể để trống</span>
                <input
                  type="text"
                  value={profile.avoid}
                  onChange={change('avoid')}
                  placeholder="Ví dụ: đậu phộng, hải sản…"
                />
              </label>
              <label>
                Số bữa ăn mỗi ngày
                <select value={profile.meals} onChange={change('meals')}>
                  {[2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>
                      {n} bữa
                    </option>
                  ))}
                </select>
              </label>
              <div className="privacy-note">
                <span>
                  <Leaf size={17} />
                </span>
                <p>Thông tin của bạn chỉ dùng để tạo gợi ý kế hoạch trên thiết bị này.</p>
              </div>
            </div>
          )}

          <div className="survey-actions">
            <button className="survey-back" type="button" onClick={back}>
              <ArrowLeft size={17} /> {step === 0 ? 'Quay lại trang chủ' : 'Quay lại'}
            </button>
            <button className="btn-pill btn-coral" type="button" onClick={next}>
              {step === 3 ? 'XEM THỰC ĐƠN CỦA TÔI' : 'TIẾP TỤC'} <ArrowRight size={17} />
            </button>
          </div>
        </div>

        <p className="survey-disclaimer">
          Thông tin chỉ mang tính tham khảo, không thay thế tư vấn chuyên môn.
        </p>
      </div>
    </section>
  );
}

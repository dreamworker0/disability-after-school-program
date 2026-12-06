import { Clock, Pencil, Trash2, Users } from 'lucide-react';
import { WEEKDAY_LABELS, WEEKDAY_ORDER, hasWeekdayOverrides, type DailyPlanTemplate } from '../../../types/dailyPlanTemplate';

interface Props {
  tmpl: DailyPlanTemplate;
  users: string[];
  handleLabelChange: (tmpl: DailyPlanTemplate, target: HTMLInputElement) => void;
  handleEditClick: (tmpl: DailyPlanTemplate) => void;
  handleDelete: (tmpl: DailyPlanTemplate) => void;
}

/** 하루 계획틀 카드(이름 수정·요일별 배지·이용자 수·슬롯 미리보기). DailyPlanTemplateManager에서 추출. */
export default function DailyPlanTemplateCard({ tmpl, users, handleLabelChange, handleEditClick, handleDelete }: Props) {
  const usageCount = users.length;
  return (
              <div key={tmpl.id} className="glass-card p-5 flex flex-col gap-4 group/card hover:shadow-xl hover:shadow-primary-500/5 hover:-translate-y-1 transition-all duration-300 border border-white/40 dark:border-surface-700/50 hover:border-primary-500/30 dark:hover:border-primary-400/30 relative overflow-hidden">
                {/* 배경 장식 */}
                <div className="absolute top-0 right-0 w-32 h-32 bg-gradient-to-bl from-primary-500/5 to-transparent rounded-bl-full pointer-events-none opacity-0 group-hover/card:opacity-100 transition-opacity duration-500" />
                
                {/* 계획틀 헤더 */}
                <div className="flex items-start justify-between gap-2 relative z-10">
                  <input
                    type="text"
                    className="text-lg font-bold text-surface-900 dark:text-surface-50 bg-transparent border-b-2 border-transparent hover:border-surface-300 dark:hover:border-surface-600 focus:border-primary-500 focus:outline-none px-1 py-0.5 w-full transition-all"
                    defaultValue={tmpl.label}
                    onBlur={e => handleLabelChange(tmpl, e.target)}
                    title="클릭하여 이름 수정"
                  />
                  <div className="flex items-center gap-1 shrink-0 bg-surface-50 dark:bg-surface-800/80 p-1 rounded-lg border border-surface-100 dark:border-surface-700/50 shadow-sm opacity-60 group-hover/card:opacity-100 transition-opacity">
                    <button
                      onClick={() => handleEditClick(tmpl)}
                      className="p-1.5 text-surface-500 hover:text-primary-600 dark:hover:text-primary-400 hover:bg-white dark:hover:bg-surface-700 rounded-md transition-all shadow-sm hover:shadow"
                      title="슬롯 편집"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => handleDelete(tmpl)}
                      className="p-1.5 text-surface-500 hover:text-red-600 dark:hover:text-red-400 hover:bg-white dark:hover:bg-surface-700 rounded-md transition-all shadow-sm hover:shadow"
                      title="삭제"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* 요일별 시간표 배지 */}
                {hasWeekdayOverrides(tmpl) && (
                  <div
                    className="flex flex-wrap items-center gap-1.5 px-1 relative z-10"
                    title="요일별로 다른 시간표를 사용합니다."
                  >
                    <span className="text-[10px] font-semibold text-amber-700 dark:text-amber-300 uppercase tracking-wider">
                      요일별
                    </span>
                    {WEEKDAY_ORDER.map(w => {
                      const overridden = !!(tmpl.slotsByWeekday?.[w] && tmpl.slotsByWeekday[w]!.length > 0);
                      return (
                        <span
                          key={w}
                          className={`inline-flex items-center justify-center w-5 h-5 rounded-md text-[10px] font-bold border ${
                            overridden
                              ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-200 border-amber-300 dark:border-amber-700'
                              : 'bg-surface-100 dark:bg-surface-800/60 text-surface-400 dark:text-surface-600 border-surface-200 dark:border-surface-700'
                          }`}
                          title={overridden ? `${WEEKDAY_LABELS[w]}요일: 별도 시간표` : `${WEEKDAY_LABELS[w]}요일: 공통`}
                        >
                          {WEEKDAY_LABELS[w]}
                        </span>
                      );
                    })}
                  </div>
                )}

                {/* 이용자 연결 수 */}
                <div 
                  className="flex items-center gap-2 text-sm px-1 relative z-10"
                  title={users.length > 0 ? users.join(', ') : ''}
                >
                  <div className="flex-shrink-0 w-7 h-7 rounded-full bg-surface-100 dark:bg-surface-800 flex items-center justify-center border border-surface-200 dark:border-surface-700 shadow-sm">
                    <Users className="w-3.5 h-3.5 text-surface-500 dark:text-surface-400" />
                  </div>
                  <div className="flex flex-col">
                    <span className="text-[10px] font-medium text-surface-500 dark:text-surface-400 uppercase tracking-wider">이번 달 연결된 이용자</span>
                    <span className="text-sm font-medium text-surface-700 dark:text-surface-300 leading-none mt-0.5">
                      <strong className="text-surface-900 dark:text-surface-100 font-bold">{usageCount}</strong>명
                    </span>
                  </div>
                </div>

                {/* 연결된 이용자 이름 목록 */}
                {users.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 px-1 relative z-10">
                    {users.map(name => (
                      <span
                        key={name}
                        className="text-xs px-2 py-0.5 rounded-md bg-surface-100 dark:bg-surface-800 text-surface-600 dark:text-surface-300 border border-surface-200/70 dark:border-surface-700/70"
                      >
                        {name}
                      </span>
                    ))}
                  </div>
                )}

                {/* 슬롯 미리보기 */}
                <div className="mt-2 relative z-10">
                  {hasWeekdayOverrides(tmpl) ? (
                    /* 요일별 override가 있으면 요일 그룹으로 표시 */
                    <div className="flex flex-col gap-3">
                      {WEEKDAY_ORDER.map(w => {
                        const daySlots = tmpl.slotsByWeekday?.[w];
                        if (!daySlots || daySlots.length === 0) return null;
                        return (
                          <div key={w}>
                            <div className="flex items-center gap-1.5 mb-1.5">
                              <span className="inline-flex items-center justify-center w-5 h-5 rounded-md text-[10px] font-bold border bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-200 border-amber-300 dark:border-amber-700 shrink-0">
                                {WEEKDAY_LABELS[w]}
                              </span>
                              <div className="flex-1 h-px bg-surface-200 dark:bg-surface-700" />
                            </div>
                            <div className="flex flex-col gap-1.5">
                              {daySlots.map((slot, index) => (
                                <div key={slot.id} className="group flex items-center justify-between text-sm bg-white/60 dark:bg-surface-800/40 backdrop-blur-sm border border-surface-200/60 dark:border-surface-700/60 rounded-xl px-3 py-2.5 hover:bg-white dark:hover:bg-surface-800 hover:border-primary-300/80 dark:hover:border-primary-500/50 hover:shadow-md hover:-translate-y-0.5 transition-all duration-300 relative overflow-hidden">
                                  <div className="absolute left-0 top-0 bottom-0 w-1 bg-gradient-to-b from-amber-400 to-amber-600 opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
                                  <div className="flex items-center gap-3 ml-1">
                                    <span className="text-[10px] bg-amber-50 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400 w-6 h-6 rounded-full flex items-center justify-center font-bold shadow-sm border border-amber-100/50 dark:border-amber-800/50 group-hover:scale-110 transition-transform duration-300">
                                      {index + 1}
                                    </span>
                                    <span className="font-bold text-surface-800 dark:text-surface-200 group-hover:text-amber-700 dark:group-hover:text-amber-300 transition-colors">{slot.name}</span>
                                  </div>
                                  <div className="flex items-center gap-1.5 bg-surface-100/80 dark:bg-surface-900/80 px-2.5 py-1.5 rounded-lg border border-surface-200/50 dark:border-surface-700/50 group-hover:bg-amber-50 dark:group-hover:bg-amber-900/20 group-hover:border-amber-200 dark:group-hover:border-amber-800/50 transition-colors">
                                    <Clock className="w-3.5 h-3.5 text-surface-400 dark:text-surface-500 group-hover:text-amber-500 transition-colors" />
                                    <span className="text-xs font-semibold text-surface-600 dark:text-surface-300 font-mono tracking-tight group-hover:text-amber-700 dark:group-hover:text-amber-300 transition-colors">
                                      {slot.startTime} <span className="text-surface-400 font-normal mx-0.5">-</span> {slot.endTime}
                                    </span>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        );
                      })}
                      {/* 공통 시간표를 사용하는 요일이 있는 경우 간략 안내 */}
                      {tmpl.slots.length > 0 && WEEKDAY_ORDER.some(w => !tmpl.slotsByWeekday?.[w]?.length) && (
                        <div className="flex items-center gap-1.5">
                          <span className="text-[10px] font-medium text-surface-400 dark:text-surface-500 shrink-0">기타 요일</span>
                          <div className="flex-1 h-px bg-surface-200 dark:bg-surface-700" />
                          <span className="text-[10px] text-surface-400 dark:text-surface-500">공통 시간표 적용</span>
                        </div>
                      )}
                    </div>
                  ) : tmpl.slots.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-6 px-4 bg-surface-50 dark:bg-surface-800/30 rounded-xl border border-dashed border-surface-200 dark:border-surface-700">
                      <Clock className="w-6 h-6 text-surface-300 dark:text-surface-600 mb-2" />
                      <p className="text-sm text-surface-500 dark:text-surface-400 text-center">슬롯이 없습니다.<br/>편집 버튼으로 항목을 추가하세요.</p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 xl:grid-cols-2 gap-2">
                      {tmpl.slots.map((slot, index) => (
                        <div key={slot.id} className="group flex items-center justify-between text-sm bg-white/60 dark:bg-surface-800/40 backdrop-blur-sm border border-surface-200/60 dark:border-surface-700/60 rounded-xl px-3 py-2.5 hover:bg-white dark:hover:bg-surface-800 hover:border-primary-300/80 dark:hover:border-primary-500/50 hover:shadow-md hover:-translate-y-0.5 transition-all duration-300 relative overflow-hidden">
                          {/* Accent line on hover */}
                          <div className="absolute left-0 top-0 bottom-0 w-1 bg-gradient-to-b from-primary-400 to-primary-600 opacity-0 group-hover:opacity-100 transition-opacity duration-300" />

                          <div className="flex items-center gap-3 ml-1">
                            <span className="text-[10px] bg-primary-50 dark:bg-primary-900/30 text-primary-600 dark:text-primary-400 w-6 h-6 rounded-full flex items-center justify-center font-bold shadow-sm border border-primary-100/50 dark:border-primary-800/50 group-hover:scale-110 transition-transform duration-300">
                              {index + 1}
                            </span>
                            <span className="font-bold text-surface-800 dark:text-surface-200 group-hover:text-primary-700 dark:group-hover:text-primary-300 transition-colors">{slot.name}</span>
                          </div>

                          <div className="flex items-center gap-1.5 bg-surface-100/80 dark:bg-surface-900/80 px-2.5 py-1.5 rounded-lg border border-surface-200/50 dark:border-surface-700/50 group-hover:bg-primary-50 dark:group-hover:bg-primary-900/20 group-hover:border-primary-200 dark:group-hover:border-primary-800/50 transition-colors">
                            <Clock className="w-3.5 h-3.5 text-surface-400 dark:text-surface-500 group-hover:text-primary-500 transition-colors" />
                            <span className="text-xs font-semibold text-surface-600 dark:text-surface-300 font-mono tracking-tight group-hover:text-primary-700 dark:group-hover:text-primary-300 transition-colors">
                              {slot.startTime} <span className="text-surface-400 font-normal mx-0.5">-</span> {slot.endTime}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
  );
}

import React, { useState } from 'react';

interface DepartmentManagerModalProps {
    show: boolean;
    onClose: () => void;
    departments: string[] | undefined;
    onAdd: (name: string) => Promise<void>;
    onEdit: (oldName: string, newName: string) => Promise<void>;
    onDelete: (name: string) => Promise<void>;
}

export default function DepartmentManagerModal({
    show,
    onClose,
    departments,
    onAdd,
    onEdit,
    onDelete,
}: DepartmentManagerModalProps) {
    const [newDeptName, setNewDeptName] = useState('');
    const [editingDept, setEditingDept] = useState<string | null>(null);
    const [editDeptName, setEditDeptName] = useState('');

    if (!show) return null;

    const handleAddClick = async () => {
        if (!newDeptName.trim()) return;
        await onAdd(newDeptName);
        setNewDeptName('');
    };

    const handleEditSave = async (dept: string) => {
        await onEdit(dept, editDeptName);
        setEditingDept(null);
    };

    return (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[100] flex items-center justify-center p-4 animate-fade-in">
            <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-xl w-full max-w-sm overflow-hidden animate-slide-up flex flex-col max-h-[80vh]">
                <div className="p-6 pb-4 border-b border-gray-100 dark:border-gray-700 flex items-center justify-between">
                    <h3 className="text-lg font-bold text-gray-900 dark:text-white">부서팀 관리</h3>
                    <button onClick={onClose} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition-colors">
                        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
                        </svg>
                    </button>
                </div>
                <div className="p-6 overflow-y-auto flex-1">
                    <p className="text-xs text-gray-500 dark:text-gray-400 mb-4">
                        등록된 부서팀 목록입니다. 소속된 직원이 없는 부서만 삭제할 수 있습니다.
                    </p>
                    
                    <div className="space-y-2 mb-6">
                        {(!departments || departments.length === 0) && (
                            <p className="text-sm text-center text-gray-400 py-4 bg-gray-50 dark:bg-gray-900/50 rounded-lg border border-dashed border-gray-200 dark:border-gray-700">
                                등록된 부서가 없습니다.
                            </p>
                        )}
                        {departments?.map((dept, idx) => (
                            <div key={idx} className="flex items-center justify-between p-3 bg-gray-50 dark:bg-gray-900 rounded-lg border border-gray-100 dark:border-gray-800">
                                {editingDept === dept ? (
                                    <div className="flex items-center gap-2 flex-1 mr-2">
                                        <input 
                                            type="text" 
                                            value={editDeptName} 
                                            onChange={e => setEditDeptName(e.target.value)} 
                                            className="input text-sm flex-1 py-1 px-2 min-w-0"
                                            autoFocus
                                            onKeyDown={async (e) => {
                                                if (e.key === 'Enter') {
                                                    await handleEditSave(dept);
                                                } else if (e.key === 'Escape') {
                                                    setEditingDept(null);
                                                }
                                            }}
                                        />
                                        <button 
                                            onClick={() => handleEditSave(dept)}
                                            className="text-xs bg-primary-100 text-primary-700 px-2.5 py-1.5 rounded hover:bg-primary-200 dark:bg-primary-900/30 dark:text-primary-400 dark:hover:bg-primary-900/50 transition-colors font-medium"
                                        >저장</button>
                                        <button 
                                            onClick={() => setEditingDept(null)}
                                            className="text-xs bg-surface-200 text-surface-700 px-2.5 py-1.5 rounded hover:bg-surface-300 dark:bg-surface-700 dark:text-surface-300 dark:hover:bg-surface-600 transition-colors font-medium"
                                        >취소</button>
                                    </div>
                                ) : (
                                    <>
                                        <span className="text-sm font-medium text-gray-700 dark:text-gray-200">{dept}</span>
                                        <div className="flex items-center gap-1">
                                            <button 
                                                onClick={() => {
                                                    setEditingDept(dept);
                                                    setEditDeptName(dept);
                                                }}
                                                className="text-surface-400 hover:text-primary-600 p-1.5 rounded-md hover:bg-surface-100 dark:hover:bg-surface-800 transition-colors"
                                                title="수정"
                                            >
                                                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                                                    <path strokeLinecap="round" strokeLinejoin="round" d="m16.862 4.487 1.687-1.688a1.875 1.875 0 1 1 2.652 2.652L10.582 16.07a4.5 4.5 0 0 1-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 0 1 1.13-1.897l8.932-8.931Z" />
                                                </svg>
                                            </button>
                                            <button 
                                                onClick={() => onDelete(dept)} 
                                                className="text-red-400 hover:text-red-600 p-1.5 rounded-md hover:bg-red-50 dark:hover:bg-red-900/30 transition-colors"
                                                title="삭제"
                                            >
                                                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                                                    <path strokeLinecap="round" strokeLinejoin="round" d="M14.74 9l-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 01-2.244 2.077H8.084a2.25 2.25 0 01-2.244-2.077L4.772 5.79m14.158 3.21c-3.876-.53-7.8-1.03-11.78-.166" />
                                                </svg>
                                            </button>
                                        </div>
                                    </>
                                )}
                            </div>
                        ))}
                    </div>

                    <div className="flex items-center gap-2">
                        <input
                            type="text"
                            value={newDeptName}
                            onChange={(e) => setNewDeptName(e.target.value)}
                            placeholder="새 부서명 입력"
                            className="input flex-1 text-sm"
                            onKeyDown={async (e) => {
                                if (e.key === 'Enter') {
                                    await handleAddClick();
                                }
                            }}
                        />
                        <button
                            onClick={handleAddClick}
                            className="btn-primary whitespace-nowrap text-sm px-4 py-2 h-full"
                            disabled={!newDeptName.trim()}
                        >
                            추가
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}

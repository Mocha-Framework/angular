import { Component, input, computed, output, signal } from '@angular/core';

export interface KanbanColumn {
  id: string;
  title: string;
  color?: string;
}

export interface KanbanItem {
  id: string;
  columnId: string;
  title: string;
  description?: string;
  tags?: string[];
  [key: string]: any;
}

@Component({
  selector: 'kanban',
  standalone: true,
  template: `
    <div [class]="'pro-kanban-board pro-kanban-board--' + color() + ' ' + className()">
      @for (column of columns(); track column.id) {
        <div
          [class]="'pro-kanban-column pro-kanban-column--' + (column.color || color())"
          (dragover)="onDragOverColumn($event, column.id)"
          (drop)="onDropColumn($event, column.id)"
        >
          @if (renderColumnHeader()) {
            <div [innerHTML]="renderColumnHeader()!(column, getColumnItems(column.id))"></div>
          } @else {
            <div class="pro-kanban-column-header">
              <div class="pro-kanban-column-title-container">
                <span class="pro-kanban-column-dot"></span>
                <h3 class="pro-kanban-column-title">{{ column.title }}</h3>
              </div>
              <span class="pro-kanban-column-badge">{{ getColumnItems(column.id).length }}</span>
            </div>
          }

          <div class="pro-kanban-cards-container">
            @for (item of getColumnItems(column.id); track item.id; let idx = $index) {
              @if (draggedItem() && dragOverColumnId() === column.id && dragOverIndex() === idx) {
                <div class="pro-kanban-drop-indicator"></div>
              }
              <div
                draggable="true"
                (dragstart)="onDragStart($event, item)"
                (dragend)="onDragEnd()"
                (dragover)="onDragOverCard($event, item, column.id, idx)"
                [class.pro-kanban-card--dragging]="draggedItem()?.id === item.id"
                class="pro-kanban-card"
                (click)="handleCardClick(item)"
              >
                @if (renderItem()) {
                  <div [innerHTML]="renderItem()!(item)"></div>
                } @else {
                  <div class="pro-kanban-card-title">{{ item.title }}</div>
                  @if (item.description) {
                    <div class="pro-kanban-card-desc">{{ item.description }}</div>
                  }
                  @if (item.tags && item.tags.length > 0) {
                    <div class="pro-kanban-card-tags">
                      @for (tag of item.tags; track tag) {
                        <span class="pro-kanban-card-tag">{{ tag }}</span>
                      }
                    </div>
                  }
                }
              </div>
            }

            @if (draggedItem() && dragOverColumnId() === column.id && dragOverIndex() === getColumnItems(column.id).length) {
              <div class="pro-kanban-drop-indicator"></div>
            }

            @if (getColumnItems(column.id).length === 0) {
              <div class="pro-kanban-empty-column-placeholder">
                Solte itens aqui
              </div>
            }
          </div>
        </div>
      }
    </div>
  `
})
export class KanbanComponent {
  columns = input<KanbanColumn[]>([]);
  items = input<KanbanItem[]>([]);
  color = input<string>('mauve');
  className = input<string>('');
  renderItem = input<((item: KanbanItem) => any) | undefined>(undefined);
  renderColumnHeader = input<((column: KanbanColumn, columnItems: KanbanItem[]) => any) | undefined>(undefined);

  itemsChange = output<KanbanItem[]>();
  itemClick = output<KanbanItem>();

  // `dragOverColumnId`/`dragOverIndex` track the hover target continuously (updated
  // on `dragover`), but `items` is only ever reordered once, on the final `drop`.
  // Mutating the list on every `dragenter` (the previous approach) moves DOM nodes
  // mid-gesture, which makes the browser re-evaluate drag hit-testing against the
  // shifted layout and refire dragenter/dragleave — an oscillation that reads as
  // flicker, worst right at drop. Keeping the list stable during hover avoids that.
  protected draggedItem = signal<KanbanItem | null>(null);
  protected dragOverColumnId = signal<string | null>(null);
  protected dragOverIndex = signal<number | null>(null);

  protected getColumnItems(columnId: string): KanbanItem[] {
    return this.items().filter(item => item.columnId === columnId);
  }

  private clearDragState(): void {
    this.draggedItem.set(null);
    this.dragOverColumnId.set(null);
    this.dragOverIndex.set(null);
  }

  protected onDragStart(event: DragEvent, item: KanbanItem): void {
    this.draggedItem.set(item);
    this.dragOverColumnId.set(item.columnId);
    this.dragOverIndex.set(this.getColumnItems(item.columnId).findIndex(i => i.id === item.id));
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', item.id);
    }
  }

  protected onDragEnd(): void {
    this.clearDragState();
  }

  protected onDragOverCard(event: DragEvent, item: KanbanItem, columnId: string, index: number): void {
    if (!this.draggedItem()) return;
    event.preventDefault();
    event.stopPropagation();
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const isAfter = event.clientY > rect.top + rect.height / 2;
    this.dragOverColumnId.set(columnId);
    this.dragOverIndex.set(isAfter ? index + 1 : index);
  }

  protected onDragOverColumn(event: DragEvent, columnId: string): void {
    if (!this.draggedItem()) return;
    event.preventDefault();
    // Only the column background (not a card) forwards its dragover here uninterrupted;
    // per-card handlers call stopPropagation() when they own the hit-test.
    if (event.target !== event.currentTarget) return;
    this.dragOverColumnId.set(columnId);
    this.dragOverIndex.set(this.getColumnItems(columnId).length);
  }

  protected onDropColumn(event: DragEvent, columnId: string): void {
    const dragged = this.draggedItem();
    const targetColumnId = this.dragOverColumnId() ?? columnId;
    const targetIndex = this.dragOverIndex() ?? this.getColumnItems(targetColumnId).length;
    this.clearDragState();
    if (!dragged) return;
    this.moveItem(dragged, targetColumnId, targetIndex);
  }

  private moveItem(item: KanbanItem, toColumnId: string, toIndex: number): void {
    const withoutItem = this.items().filter(i => i.id !== item.id);
    const destCount = withoutItem.filter(i => i.columnId === toColumnId).length;
    const clampedIndex = Math.min(Math.max(toIndex, 0), destCount);
    const movedItem = item.columnId === toColumnId ? item : { ...item, columnId: toColumnId };

    const result: KanbanItem[] = [];
    let seenInColumn = 0;
    let inserted = false;
    for (const current of withoutItem) {
      if (!inserted && current.columnId === toColumnId && seenInColumn === clampedIndex) {
        result.push(movedItem);
        inserted = true;
      }
      if (current.columnId === toColumnId) seenInColumn++;
      result.push(current);
    }
    if (!inserted) result.push(movedItem);

    this.itemsChange.emit(result);
  }

  protected handleCardClick(item: KanbanItem): void {
    this.itemClick.emit(item);
  }
}
